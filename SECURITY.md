# Security

FlashForward runs on your own machine, starts your agent CLI as a subprocess, drives a real Chrome and keeps your
businesses' keys in its database. Security problems matter here, so thank you for reporting them.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately on GitHub: the repository's **Security** tab →
**Report a vulnerability** ([direct link](https://github.com/flashforwardhq/flashforward/security/advisories/new)).

Include what you found, how to reproduce it, and what an attacker could do with it. We'll acknowledge it within a few
days, keep you posted while we fix it, and credit you in the advisory unless you'd rather not be named.

## What's in scope

- the local server (`src/server.ts`): it should only answer on `127.0.0.1`, refuse other `Host` headers (DNS
  rebinding) and refuse cross-site requests;
- anything that lets a web page, a post, a competitor's site or other content Flash reads make your agent or Chrome do
  something you didn't approve (prompt injection that crosses the approval step);
- anything that publishes without your approval;
- leaking keys, tokens or one business's data to another business or outside the machine.

## Supported versions

Fixes go into the latest release. Please upgrade before reporting.
