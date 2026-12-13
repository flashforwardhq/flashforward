// "Choose folder…" (app 1.11.0): the Mac's own folder window. A stand-in osascript on PATH plays the Mac's answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bin = mkdtempSync(join(tmpdir(), 'ff-osa-'));
const fake = (body: string) => { writeFileSync(join(bin, 'osascript'), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, 'osascript'), 0o755); };
process.env.PATH = `${bin}:${process.env.PATH}`;

test('the folder picked comes back as a path; Cancel is no folder; a refusal says how to allow it', { skip: process.platform !== 'darwin' }, async () => {
  const { chooseFolder } = await import('../src/choose-folder.ts');
  fake('for a; do last="$a"; done; echo "/Users/x/Sites/my site/"'); // the arguments end with the prompt and the start folder
  assert.equal(await chooseFolder('Pick it'), '/Users/x/Sites/my site');
  fake('echo "execution error: User canceled. (-128)" >&2; exit 1');
  assert.equal(await chooseFolder('Pick it'), null);
  fake('echo "execution error: Not authorized to send Apple events to System Events. (-1743)" >&2; exit 1');
  await assert.rejects(chooseFolder('Pick it'), /Privacy & Security → Automation.*type the folder’s full path/);
  fake('echo "something odd" >&2; exit 1');
  await assert.rejects(chooseFolder('Pick it'), /didn’t open\. Type the folder’s full path instead\. \(Details: .*something odd/);
  // The prompt goes in as an argument, never into the script (so quotes in it can't change what runs).
  fake(`printf '%s\\n' "$@" > ${join(bin, 'args')}; echo /tmp`);
  await chooseFolder('He said "hi"', '/nonexistent');
  const args = (await import('node:fs')).readFileSync(join(bin, 'args'), 'utf8').trim().split('\n');
  assert.equal(args.at(-2), 'He said "hi"');
  assert.equal(args.at(-1), (await import('node:os')).homedir(), 'a folder that isn’t there starts from home');
  rmSync(bin, { recursive: true, force: true });
});
