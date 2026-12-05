# Contributing to FlashForward

Thanks for helping. FlashForward is built so that people and their agents can extend it: most new work is a
**module** (a tool like Social posts or SEO & AEO) on top of a small core.

## Where to start

- [README.md](README.md): what it is and how to run it.
- [AGENTS.md](AGENTS.md): how the platform works, how to build a module, and the rules for changing the core. If you
  work with Claude Code, Codex or another agent, point it here; `CLAUDE.md` already does.
- [RELEASING.md](RELEASING.md): versions, migrations, upgrades and rollbacks.
- [PLAN.md](PLAN.md) and [GAMEPLAN.md](GAMEPLAN.md): what's built, what's next, and the decisions behind it.

Bugs and feature ideas: open an [issue](https://github.com/flashforwardhq/flashforward/issues). Questions and module
ideas: [Discussions](https://github.com/flashforwardhq/flashforward/discussions). Security problems: see
[SECURITY.md](SECURITY.md), not a public issue.

## Making a change

1. Fork, then branch from `main`.
2. Keep it focused: one fix or feature per pull request; fixes and clean-ups in separate commits.
3. Before you open the PR:
   ```bash
   npm run check      # type-check the server and the dashboard
   npm test           # runs on a throwaway database
   npm run versions   # did each changed module (and the core) bump its version?
   ```
4. Bump versions and add a CHANGELOG entry as [RELEASING.md](RELEASING.md) describes.
5. The PR description says what changed, why, and how you checked it.

House rules from AGENTS.md that matter most: nothing goes out without the owner's approval; migrations are never
edited once released (add a new one); the core's module interface only changes additively within a major version.

## Contributor Licence Agreement

Before your first pull request can be merged you'll be asked to sign our [CLA](CLA.md), once, by a comment from the
CLA Assistant bot. You keep the copyright in your contribution; the CLA lets the maintainers distribute it under the
AGPL-3.0 and, if needed later, under other licences (for example, to relicense the module interface more permissively
or to offer a commercial licence). Without it we couldn't change the licence of code we don't own.

## Code of conduct

Everyone taking part follows our [Code of Conduct](CODE_OF_CONDUCT.md).
