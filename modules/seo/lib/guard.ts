// Which files of the site Flash may draft changes to (1.24.0, owner's call 2026-12-17): only the public part, what
// visitors and Google see. Server code, private settings and anything behind a login are left out at drafting, so a draft
// never asks the owner to approve one. Plain code, no model.

/** Why Flash may not change this file, in plain words; '' when it may. `file` is relative to the site's folder. */
export function offLimits(file: string): string {
  const f = file.replace(/\\/g, '/').replace(/^(\.?\/)+/, '');
  const parts = f.split('/'), name = parts[parts.length - 1].toLowerCase(), dirs = parts.slice(0, -1).map((d) => d.toLowerCase());
  // Private settings and what the site is installed or deployed with.
  if (/^\.env/.test(name) || /\.(pem|key|p12|pfx)$/.test(name) || /^(\.npmrc|\.netrc|secrets?\.[a-z]+|credentials?\.[a-z]+)$/.test(name)) return 'holds private settings';
  if (/^(package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|dockerfile.*|docker-compose.*)$/.test(name) || dirs[0] === '.github' || dirs[0] === '.git') return 'sets what the site is built from, not what it says';
  // The folders pages are made in: what comes after them is a web address.
  const at = dirs.findIndex((d, i) => ['pages', 'app', 'routes'].includes(d) && (i === 0 || ['src', 'frontend', 'web', 'site', 'www', 'website'].includes(dirs[i - 1]) || i === dirs.length - 1));
  const route = at < 0 ? [] : [...dirs.slice(at + 1), name.replace(/\.[a-z]+$/, '')];
  // Server code. A sitemap, robots.txt, feed or llms.txt made in code is public.
  const feed = /(sitemap|robots|llms|feed|rss|manifest|\.xml|\.txt|\.json)/.test(`${dirs[dirs.length - 1] ?? ''}/${name}`);
  if (['api', 'server', 'functions', 'supabase', 'prisma', 'lambda'].includes(dirs[0]) || (dirs[0] === 'src' && ['api', 'server', 'functions'].includes(dirs[1])) || dirs[0] === 'netlify' || route.slice(0, -1).includes('api') || route[0] === 'api') return 'is server code';
  if (/^middleware\.[cm]?[jt]s$/.test(name) || (!feed && (/^route\.[cm]?[jt]s$/.test(name) || /^\+(server|page\.server|layout\.server)\.[jt]s$/.test(name)))) return 'is server code';
  // Behind a login.
  if (route.some((r) => /^(login|log-in|signin|sign-in|logout|auth|\(auth\)|account|my-account|admin|wp-admin|dashboard|\(dashboard\)|\(protected\))$/.test(r))) return 'is part of a login or account area';
  return '';
}
