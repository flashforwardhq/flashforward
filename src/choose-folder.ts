// The Mac's own "Choose a folder" window (app 1.11.0, owner's call 2026-12-11): the owner clicks the folder instead of
// typing its path. Shown through System Events so it comes in front of the browser (a dialog of a background program
// stays behind; checked on macOS). The first time, macOS may ask to let Terminal (or whatever FlashForward was started
// from) control System Events: that's this window. Mac only, like FlashForward.
import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';

// The prompt and the starting folder go in as arguments, never into the script's text.
const SCRIPT = [
  'on run argv',
  '  tell application "System Events"',
  '    activate',
  '    set f to choose folder with prompt (item 1 of argv) default location (POSIX file (item 2 of argv))',
  '  end tell',
  '  return POSIX path of f',
  'end run',
];

let open = false;

/** The folder the owner picked (a full path, no trailing slash), or null if they pressed Cancel. */
export async function chooseFolder(prompt: string, start?: string): Promise<string | null> {
  if (process.platform !== 'darwin') throw new Error('Choosing a folder works on a Mac. Type the folder’s full path instead.');
  if (open) throw new Error('The “Choose a folder” window is already open: look for it on your screen (it may be behind this one).');
  const from = start && existsSync(start) && statSync(start).isDirectory() ? start : homedir();
  open = true;
  try {
    return await new Promise((ok, fail) => {
      execFile('osascript', [...SCRIPT.flatMap((l) => ['-e', l]), prompt, from], { timeout: 10 * 60_000 }, (e, out, err) => {
        if (!e) return ok(String(out).trim().replace(/\/+$/, '') || null);
        const why = `${err ?? ''} ${e.message}`;
        if (/-128\b|User canceled/i.test(why)) return ok(null); // Cancel
        if (/-1743\b|-10004\b|not allowed|Not authorized/i.test(why)) {
          return fail(new Error('Your Mac didn’t let FlashForward open the “Choose a folder” window. Allow it in System Settings → Privacy & Security → Automation: under Terminal (or the app you start FlashForward from), turn on System Events. Or type the folder’s full path instead.'));
        }
        if ((e as any).killed) return fail(new Error('The “Choose a folder” window was open for 10 minutes, so it closed. Press Choose folder again.'));
        fail(new Error(`The “Choose a folder” window didn’t open. Type the folder’s full path instead. (Details: “${why.trim().slice(0, 200)}”)`));
      });
    });
  } finally { open = false; }
}
