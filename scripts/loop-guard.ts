// Guardrail for the frozen loop and 1.x module contract (`npm run guard`).
// Fails if any frozen loop file has uncommitted changes (or differs from a git base ref passed as an argument,
// e.g. `npm run guard -- origin/main`), unless explicitly authorized with `ALLOW_LOOP_EDIT=1` or `[loop]` in HEAD's subject.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const FROZEN = new Set([
  'src/heartbeat.ts',
  'src/wake.ts',
  'src/first-run.ts',
  'src/loop-settings.ts',
  'src/tools/types.ts',
]);

const git = (...a: string[]) =>
  execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const base = process.argv[2];
const files = base
  ? git('diff', '--name-only', '--relative', `${base}...HEAD`)
  : [git('diff', '--name-only', '--relative'), git('diff', '--name-only', '--relative', '--cached')].filter(Boolean).join('\n');

const touched = [...new Set(files.split('\n').map((x) => x.trim()).filter(Boolean))].filter((f) => FROZEN.has(f));
if (!touched.length) {
  console.log('Loop guard passed: no frozen loop files changed.');
  process.exit(0);
}

const subject = git('log', '-1', '--pretty=%s');
if (process.env.ALLOW_LOOP_EDIT === '1' || /\[loop\]/i.test(subject)) {
  console.log(`Loop guard bypassed (explicitly authorized): ${touched.join(', ')}`);
  process.exit(0);
}

console.error(`\nBLOCKED: frozen loop files were modified without owner authorization:\n${touched.map((f) => `- ${f}`).join('\n')}\n`);
console.error('Put module scheduling/concurrency changes in modules/<id>/module.ts (`steps` and `plan()`) or runtime settings instead.');
console.error('See AGENTS.md -> The loop and RELEASING.md -> Frozen loop policy.');
console.error('If the repo owner explicitly approved a loop change, re-run with ALLOW_LOOP_EDIT=1 or include [loop] in the commit title.');
process.exit(1);
