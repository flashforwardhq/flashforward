// `npm run versions`: checks that versions keep up with changes (AGENTS.md → Versions).
//
// For the app and for each module, it finds the last release tag (`v1.2.0` for the app, `social-v1.4.0` for a module),
// lists what changed since (committed or not), and fails when something changed but the version didn't go up, or when
// the new version has no `## <version>` entry in its CHANGELOG.md. It also checks every module fits the app
// (same major, `requires` not newer than the app). With no tag yet, there's nothing to compare: it says so.
//
//   app     src/, frontend/, scripts/, assets/, package.json, tsconfig.json, and migrations that aren't a module's
//   module  modules/<id>/ (its README.md, PLAN.md and CHANGELOG.md don't count) and migrations named *_<id>_*
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { misfit, parse, compare } from '../src/version.ts';

const ROOT = join(import.meta.dirname, '..');
const git = (...a: string[]) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

const appVersion = (src: string) => String(JSON.parse(src).version ?? '');
const moduleVersion = (src: string) => /^\s*version:\s*'([^']+)'/m.exec(src)?.[1] ?? '';
const moduleRequires = (src: string) => /\brequires:\s*'([^']+)'/.exec(src)?.[1];

const MODULES = readdirSync(join(ROOT, 'modules')).filter((id) => existsSync(join(ROOT, 'modules', id, 'module.ts'))).sort();
const ownerOf = (f: string): string | null => {
  const m = /^modules\/([^/]+)\/(.+)$/.exec(f);
  if (m) return /^(README|PLAN|CHANGELOG)\.md$/.test(m[2]) ? null : m[1];
  const mig = /^migrations\/\d+_([a-z0-9]+)_/.exec(f);
  if (mig && MODULES.includes(mig[1])) return mig[1];
  if (/^(src|frontend|scripts|assets|migrations)\//.test(f) || /^(package\.json|package-lock\.json|tsconfig\.json)$/.test(f)) return 'app';
  return null; // docs and the like: no version needed
};

const units = [
  { id: 'app', name: 'FlashForward', tag: 'v', file: 'package.json', read: appVersion, changelog: 'CHANGELOG.md' },
  ...MODULES.map((id) => ({ id, name: `Module ${id}`, tag: `${id}-v`, file: `modules/${id}/module.ts`, read: moduleVersion, changelog: `modules/${id}/CHANGELOG.md` })),
];

const problems: string[] = [];
const app = appVersion(readFileSync(join(ROOT, 'package.json'), 'utf8'));
for (const id of MODULES) {
  const src = readFileSync(join(ROOT, 'modules', id, 'module.ts'), 'utf8');
  const why = misfit({ id, version: moduleVersion(src), requires: moduleRequires(src) }, app);
  if (why) problems.push(why);
}

for (const u of units) {
  const now = u.read(readFileSync(join(ROOT, u.file), 'utf8'));
  const tag = lines(git('tag', '--list', `${u.tag}*`, '--sort=-v:refname')).find((t) => parse(t.slice(u.tag.length)));
  const log = existsSync(join(ROOT, u.changelog)) ? readFileSync(join(ROOT, u.changelog), 'utf8') : '';
  const logged = new RegExp(`^## \\[?${now.replace(/\./g, '\\.')}\\]?(\\s|$)`, 'm').test(log);
  if (!tag) {
    console.log(`${u.name} ${now}: not released yet (no ${u.tag}* tag)`);
    if (!logged) problems.push(`${u.changelog} has no “## ${now}” entry.`);
    continue;
  }
  const changed = [...new Set([...lines(git('diff', '--name-only', '--relative', tag)), ...lines(git('ls-files', '--others', '--exclude-standard'))])]
    .filter((f) => ownerOf(f) === u.id);
  const then = u.read(git('show', `${tag}:./${u.file}`));
  const a = parse(now), b = parse(then);
  if (!changed.length) { console.log(`${u.name} ${now}: no changes since ${tag}`); continue; }
  if (!a || (b && compare(a, b) <= 0)) { // no version at the tag (before versions existed): this is its first
    problems.push(`${u.name}: ${changed.length} file${changed.length > 1 ? 's' : ''} changed since ${tag} but the version is still ${now} (${u.file}). Changed: ${changed.slice(0, 6).join(', ')}${changed.length > 6 ? '…' : ''}`);
  } else {
    console.log(`${u.name} ${then || '(no version)'} → ${now}: ${changed.length} file${changed.length > 1 ? 's' : ''} changed since ${tag}`);
    if (!logged) problems.push(`${u.changelog} has no “## ${now}” entry.`);
  }
}

if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''}:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('\nVersions are in step with the changes.');
