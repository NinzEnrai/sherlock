# Sherlock

The Sherlock plugin provides a left-sidebar page and agent tools for checking
usernames across publicly indexed sites with the open-source
[Sherlock](https://github.com/sherlock-project/sherlock) engine.

## What it adds

- **Sidebar entry "Sherlock"** with a scan form, results table, run history,
  status filters, and JSON/CSV export.
- **Host service** that validates requests, runs the pinned Sherlock engine
  without a shell, stores every run with its raw CSV and logs, and supports
  cancel and timeout.
- **Agent tools** `sherlock_scan` and `sherlock_run` over the same service.
- **Skill** `sherlock` describing when to use the tools and how to interpret
  results.

## Limits and safety

- A `Claimed` row means a public profile URL looked present for that site's
  current rule. It is not proof of identity or ownership; corroborate before
  drawing conclusions. `Unknown`/`WAF` and `Illegal` are not `Available`.
- The plugin requires the operator to confirm a legitimate purpose before a
  scan. It performs unauthenticated public checks only; it does not log in,
  bypass paywalls, or collect leaked credentials.
- NSFW sites are excluded unless both the host config and the request allow
  them.
- The site catalog is pinned in `data/site-pack.json`; scans do not fetch site
  rules or exclusions from GitHub. Updating the engine/site pack is deliberate.
- Run artifacts may contain sensitive investigation targets and stay under the
  configured `runsDir` (default `/root/OSINT/sherlock-runs`).
