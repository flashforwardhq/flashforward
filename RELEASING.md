# Releasing FlashForward and its modules

How to version, release, migrate, upgrade and roll back the app (the core) and each module. Written for the people who
build FlashForward, for anyone building a module, for people running it, and for their agents (Claude Code, Codex).
Why versions work this way: [AGENTS.md → Versions](AGENTS.md#versions).

## Quick reference

| I want to… | Do this |
|---|---|
| See what's installed | `npm run ff -- version` (or Settings → Versions in the dashboard) |
| Release a module | bump `version` in `modules/<id>/module.ts` → `## x.y.z` in its `CHANGELOG.md` → `npm run check && npm test && npm run versions && npm run guard` → commit → tag `<id>-vx.y.z` |
| Release the core | `npm version x.y.z --no-git-tag-version` → `## x.y.z` in `CHANGELOG.md` → checks → commit → tag `vx.y.z` |
| Change the database | `npm run migration -- <id>_<what>` → write Up and Down → `npm start` runs it |
| Undo the last migration | `npm run ff -- migrate down` (needs its file, so do it before checking out older code) |
| Upgrade an install | stop it → back up `data/` → `git pull` → `npm install` → `npm start` |
| Roll back | stop it → back up → `migrate down` for each migration the release added → `git checkout <tag>` → `npm start` |

## Agent versioning chart

Agents: follow this decision flow before preparing any commit or release.

```
What files did you change?
  │
  ├── Only docs (README.md, PLAN.md, AGENTS.md, RELEASING.md, modules/*/README.md)
  │     └── No version bump needed (`npm run versions` ignores docs).
  │
  ├── Only one module (modules/<id>/..., migrations/*_<id>_*.sql)
  │     ├── Bug fix, prompt/skill tuning, copy, UI fix ──▶ Bump module PATCH (1.0.0 → 1.0.1)
  │     └── New step, style, screen, setting, or table ──▶ Bump module MINOR (1.0.0 → 1.1.0)
  │           (Update `requires` in module.ts ONLY if it uses a newer core feature.)
  │
  ├── Core files (src/, frontend/, scripts/, assets/, package.json, core migrations)
  │     ├── Bug fix, UI fix, internal refactor (no new module API) ──▶ Bump app PATCH (1.0.0 → 1.0.1)
  │     ├── Additive module contract (new hook, StepContext field, helper) ──▶ Bump app MINOR (1.0.0 → 1.1.0)
  │     └── Breaking contract change (removing/changing hook, helper, core table) ──▶ Bump app & ALL modules to 2.0.0
  │
  └── Both core and a module
        └── Bump the app (patch/minor) AND that module (patch/minor); set `requires` if needed.
```

### 1.0.0 open-source baseline & tagging

FlashForward starts open source at **`1.0.0`** across the core and every module:
- App: `package.json` `1.0.0` → tag `v1.0.0`
- SEO & AEO: `modules/seo/module.ts` `version: '1.0.0'`, `requires: '1.0.0'` → tag `seo-v1.0.0`
- Social posts: `modules/social/module.ts` `version: '1.0.0'`, `requires: '1.0.0'` → tag `social-v1.0.0`

**Pre-commit verification (all must pass):**
```bash
npm run check      # TypeScript checks for server + frontend
npm test           # Loop, first-run, settings, profile, and approval tests
npm run versions   # Verifies version bumps + CHANGELOG.md entries + module compatibility
npm run guard      # Verifies frozen loop files were not edited without authorization
npm run build      # Required whenever frontend/ changed
```

## Frozen loop policy

The core scheduler (`src/heartbeat.ts`, `src/wake.ts`, `src/first-run.ts`, `src/loop-settings.ts`, and `src/tools/types.ts`) is **frozen**. Agents working on modules or dashboard features must **not** modify these files to work around a module issue.

- **How to customize behavior safely:**
  - Step lane (`quick` / `long`), `timeoutMs`, `thinks`, `anytime`, `manual`: set on `Step` in `modules/<id>/module.ts`.
  - Step ordering, prerequisites, `maxAttempts`, `runAt`: implement in `modules/<id>/module.ts`'s `plan()` using `firstRun()`, `enqueue()`, and `startNow()`.
  - Concurrency, intervals, quiet hours, daily limits, timezone, pause: adjust via Settings → Loop / Engine or `npm run ff -- loop set`.
- **When a core loop change is truly required:** get explicit owner approval first, add regression tests in `test/loop.test.ts` (or `test/first-run.test.ts`), pass `ALLOW_LOOP_EDIT=1 npm run guard` (or include `[loop]` in the commit subject), and bump the app version + `CHANGELOG.md`.

## What has a version

- **The app (the core):** `version` in `package.json`. It covers the loop (`src/heartbeat.ts`), approvals, connectors,
  the database's core tables, the CLI and the dashboard (`frontend/`). Tag: `v1.2.0`. Changes: [CHANGELOG.md](CHANGELOG.md).
- **Each module:** `version` (and `requires`) in `modules/<id>/module.ts`. It covers everything in `modules/<id>/` and its
  migrations (`*_<id>_*.sql`). Tag: `<id>-v1.4.0`, e.g. `social-v1.4.0`. Changes: `modules/<id>/CHANGELOG.md`.
- The core's own tools (`core`, `business` in `src/tools/`) are part of the app and carry its version.

A module's major always equals the app's. On start, a module that doesn't fit the app (another major, or `requires` a
newer app) is skipped with the reason, shown in Settings → Versions and `ff version`; its queued runs wait for it.

## Choosing the next version

Versions are `major.minor.patch`. Bump the one part that matches the biggest change in the release.

| The release has… | Bump | Example |
|---|---|---|
| Fixes and tuning only: a bug fix, a better skill or prompt, copy, a UI fix | patch | social 1.3.0 → 1.3.1 |
| Something new the owner can use: a style, a step, a screen, a setting, a new table | minor | social 1.3.1 → 1.4.0 |
| In the core: something new for modules (a hook, a helper, a field on `StepContext`) | app minor | app 1.0.2 → 1.1.0 |
| A module starts using that new core piece | module minor + `requires: '1.1.0'` | social 1.4.0 → 1.5.0 |
| A breaking change to the module contract (removing or changing a hook, helper or core table a module uses) | app major, and every module to the same major | app 2.0.0, social 2.0.0, seo 2.0.0 |

- A module can't go to a new major on its own. If a module's own change would break its users' data, ship a migration
  that converts the data instead: then it's a minor.
- Docs (`README.md`, `PLAN.md`, `AGENTS.md`, this file) don't need a bump, and `npm run versions` ignores them.
- A pre-release is allowed for testing: `1.5.0-beta.1`. Tag it the same way (`social-v1.5.0-beta.1`).

## Release a module

Example: Social posts, with a better post-writing skill and a new Reel style.

1. **Work on a branch** (`social/<what>`), as today. Change only `modules/social/` and `*_social_*` migrations. If you need
   something from the core, that's a core change: see [Release the core and a module together](#release-the-core-and-a-module-together).
2. **Pick the version.** A new style is something new, so a minor: `1.3.1` → `1.4.0`.
3. **Bump it** in `modules/social/module.ts`:
   ```ts
   version: '1.4.0',
   requires: '1.0.0',   // raise only if this release uses something added in a newer app
   ```
4. **Write the changelog** at the top of `modules/social/CHANGELOG.md`, in plain words, for the owner:
   ```md
   ## 1.4.0 (2026-12-15)

   - New Reel style: Countdown.
   - Posts open with a sharper first line (skills/write-post.md).
   ```
5. **Check:** `npm run check && npm run versions`. `versions` fails if something in the module changed since its last tag
   and the version or the changelog didn't keep up.
6. **Try it:** `npm start`, make a post in the new style, and check Settings → Versions shows `Social posts 1.4.0`.
7. **Commit and merge** to `main` (the branch people install from). Message, e.g. `Social posts 1.4.0: Countdown Reel style`.
8. **Tag the merged commit and push the tag:**
   ```bash
   git tag social-v1.4.0
   git push origin social-v1.4.0
   ```

The app's version doesn't move. Posts made from now on record `social 1.4.0`, so their results can be compared with
posts from 1.3.1.

## Release the core

Example: a fix in the heartbeat and a new `Tool` hook.

1. **Work on a branch.** Keep the contract promise: within 1.x, only **add**. Don't rename, remove or change the
   meaning of anything a module uses (`src/tools/types.ts`, `frontend/lib/modules/index.ts`, the core helpers and tables:
   the list is in [AGENTS.md → Versions](AGENTS.md#versions)). If something must go, keep it working, mark it
   `@deprecated` with what to use instead, and remove it in the next major.
2. **Pick the version:** a new hook is something new for modules, so a minor: `1.0.2` → `1.1.0`.
3. **Bump it** (this updates `package.json` and `package-lock.json`, without a commit or tag):
   ```bash
   npm version 1.1.0 --no-git-tag-version
   ```
4. **Write the changelog** at the top of `CHANGELOG.md`. Name any new hook or helper, so module authors can use it.
5. **Check:** `npm run check && npm run versions`.
6. **Try it** with every module: `npm start`; Settings → Versions shows every module loaded.
7. **Commit, merge to `main`, tag and push the tag:** `git tag v1.1.0 && git push origin v1.1.0`.

## Release the core and a module together

When a module needs something new from the core:

1. Release the core first (minor, e.g. `1.1.0`), as above.
2. Then release the module with `requires: '1.1.0'` and its own minor.
3. Both can go in one merge. Tag both: `v1.1.0` and `social-v1.5.0`.

Anyone on an older app gets the module skipped with "needs FlashForward 1.1.0 or newer. Update FlashForward." instead
of a crash.

## Migrations

Every database change is a migration in `migrations/`, applied on every start, under a lock, so two processes never
migrate at once. They're tracked in the `pgmigrations` table.

### Write one

```bash
npm run migration -- social_reel_music     # a module's: <module id>_<what>
npm run migration -- core_runs_priority    # the core's: any name that doesn't start with a module id
```

This creates `migrations/<timestamp>_<name>.sql` with two parts. Fill in both:

```sql
-- Up Migration
-- Reel music (2026-12-15). Why this change exists, in a sentence or two.
CREATE TABLE social_music (
  id bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  file text NOT NULL
);

-- Down Migration
DROP TABLE social_music;
```

### Rules

- **A module only touches its own tables.** They are named `<id>_…` and keyed by `business_id … ON DELETE CASCADE`.
  It never alters a core table or another module's. If a module needs a core column, that's a core change.
- **Never edit a migration that has run anywhere** (your machine counts). Add a new one that changes things further.
- **Always write the Down part**, so a release can be rolled back.
- **Add first, remove later.** New columns get a default (`NOT NULL DEFAULT ''`), so code from the last release still
  works on the new database. To remove or rename something, do it in two releases: first stop using it, then drop it.
- **Convert data in the migration** when its shape changes (an `UPDATE` in Up, the reverse in Down), so nobody has to do
  anything by hand.
- **Test both ways** before you commit: `npm start` (Up runs), `npm run ff -- migrate down` (Down runs), `npm start` again.

### Order

Migrations run in timestamp order, but one with an older timestamp that arrives later still runs (`checkOrder: false`
in `src/db.ts`). Modules are built on separate branches, so a module's migration can arrive after another module's
newer one has already run. That's safe because each module touches only its own tables. Within one module, or within
the core, keep them in order: create them with `npm run migration`, which stamps the current time.

`npm run ff -- migrate down` undoes the last migration that **ran** (not the one with the newest timestamp), one at a
time. It needs the migration's file, so undo migrations before checking out older code.

## Upgrade an install

For anyone running FlashForward, and for the agent helping them:

1. **Stop it** (Ctrl+C in its terminal). The current run finishes or is picked up again on the next start.
2. **Back up** your data: copy the `data/` folder somewhere safe (it holds the database and everything Flash wrote).
   With your own Postgres (`DATABASE_URL`), use `pg_dump` instead.
3. **Get the new version:**
   ```bash
   git pull
   npm install
   ```
4. **Read what changed:** `CHANGELOG.md` and `modules/*/CHANGELOG.md`.
5. **Start it:** `npm start`. New migrations run by themselves (`[db] migrated: …` in the terminal).
6. **Check:** `npm run ff -- version`. Every module should be loaded. A line that says `not loaded` gives the reason,
   usually "Update FlashForward".

## Roll back a release

When a release goes wrong, you can go back to a tag.

1. **Stop it** and **back up `data/`**, as above.
2. **Undo the migrations the bad release added**, while their files are still here. List them with
   `git diff --name-only <good tag> -- migrations/`, then run `npm run ff -- migrate down` once per migration
   (newest first). Undoing drops whatever those migrations added, so copy out anything you want to keep.
3. **Check out the good version:** `git checkout <good tag>` (e.g. `social-v1.3.1` or `v1.0.2`), then `npm install`.
4. **Start it** and check `npm run ff -- version`.

If you skip step 2, older code usually still runs: migrations only add, and the app ignores applied migrations whose
files are gone. Their tables and columns stay in the database until you upgrade again.

Rolling back a single module this way also rolls back everything else in that commit. Moving modules separately
needs modules installed on their own (planned, see [AGENTS.md → Versions](AGENTS.md#versions)).

## For agents

- Releasing is the maintainer's call. **Never** commit, tag, push or merge to `main` unless the owner asked for that
  release. Pushing to `main` also deploys the website (Vercel).
- Before you say a change is ready: `npm run check`, `npm test`, `npm run versions`, and `npm run guard` pass, the right version went up, and the
  changelog says what changed in plain words.
- Changed a module's files (`modules/<id>/`, `*_<id>_*` migrations)? Bump that module, not the app. Changed `src/`,
  `frontend/`, `scripts/` or a core migration? Bump the app. Changed both? Bump both.
- When upgrading an install for the owner: back up `data/` first, and show them what changed from the changelogs.
- Never edit a migration that has run. Never undo a migration on the owner's database without telling them what it drops.
