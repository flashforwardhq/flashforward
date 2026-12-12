// Nothing a job does changes the owner's screen (the owner's rule, 2026-12-06 and 2026-12-07): job tabs open in a window
// behind theirs (src/chrome.ts `openTab`), and when a job needs them it makes a task instead of showing a window. Only a
// button the owner presses that moment may bring Chrome forward: Show (Settings → Agent and Chrome, Setup's Keyword
// Planner tab) and the Google sign-in they start. This check fails when a new place tries to. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? (f === 'node_modules' ? [] : files(p)) : /\.ts$/.test(f) ? [p] : [];
});

/** Each allowed place, by file, with how many times it may appear there. */
const ALLOWED: Record<string, number> = {
  'src/chrome.ts': 2,               // openTab's `front` (only when asked) and show() (the owner's Show button)
  'modules/seo/lib/planner.ts': 1,  // showPlannerTab: Setup's Show for the Keyword Planner tab
  'modules/seo/module.ts': 1,       // openGoogleSignIn: the owner pressed Connect Search Console
  'modules/seo/lib/robot.ts': 1,    // openRobot: the owner pressed Open the window / Open Google so I can solve it
};
const FOCUS = /Page\.bringToFront|Target\.activateTarget|\{ front: true \}|front: !!|\.show\(\)/g;

test('only a button the owner presses may bring Chrome forward', () => {
  const found: Record<string, string[]> = {};
  for (const f of [...files(join(ROOT, 'src')), ...files(join(ROOT, 'modules'))]) {
    const rel = relative(ROOT, f);
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return; // comments
      for (const m of line.matchAll(FOCUS)) (found[rel] ??= []).push(`${rel}:${i + 1} ${m[0]}`);
    });
  }
  const extra = Object.entries(found).flatMap(([rel, hits]) => {
    // agent-setup.ts calls agentChrome.show() for Settings → Agent and Chrome → Open Chrome (the owner's button).
    const allowed = rel === 'src/agent-setup.ts' ? 1 : ALLOWED[rel] ?? 0;
    return hits.length > allowed ? hits : [];
  });
  assert.deepEqual(extra, [], `Something new brings Chrome forward. A job must stay behind and make a task when it needs the owner:\n${extra.join('\n')}`);
});

test('job tabs open behind, in a window of their own, and job Chrome starts hidden', () => {
  const chrome = readFileSync(join(ROOT, 'src', 'chrome.ts'), 'utf8');
  assert.match(chrome, /Target\.createTarget', \{ url, background: !front, newWindow \}/);
  assert.match(chrome, /async function openTab\(url = 'about:blank', \{ front = false \} = \{\}\)/);
  assert.match(chrome, /spawn\('open', \['-g',/);
});
