// Runs before `npm start`, `npm run dev` and `npm run ff` (app 1.13.0, onboarding phase 7). Plain JavaScript with no
// imports from the app, so it works on any Node: FlashForward's own files are TypeScript, which an old Node can't read,
// and it used to fail with "Unknown file extension .ts" and nothing else. Silent when all is well.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NODE_MIN = '22.18.0'; // keep in step with "engines" in package.json (test/startup.test.ts checks)
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function olderThan(version, min = NODE_MIN) {
  const a = String(version).replace(/^v/, '').split('.').map(Number), b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) < b[i];
  return false;
}

export function problems(version = process.version, dir = root) {
  const out = [];
  if (olderThan(version)) out.push(`FlashForward needs Node.js ${NODE_MIN} or newer, and this Mac has ${version}. ` +
    'Install the current LTS from https://nodejs.org (or run: brew upgrade node), close this Terminal window, ' +
    'open a new one and run npm start again.');
  else if (!existsSync(join(dir, 'node_modules', 'pg')) || !existsSync(join(dir, 'node_modules', 'embedded-postgres')))
    out.push('FlashForward’s parts aren’t installed yet. In this folder, run npm install (about a minute), then npm start again.');
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const found = problems();
  if (found.length) {
    console.error(`\n[flashforward] ${found.join('\n\n')}\n`);
    process.exit(1);
  }
}
