# @dsh-local/sherlock

A DeepSeek Harness Web bundle that wraps the official Sherlock username
enumeration engine and exposes the fork's safe email/image evidence providers.

The sidebar **Sherlock** page has three tabs: **Username** (scan form,
results, history, export), **Email** (safe public-source pivot), and
**Image** (local-only evidence pack). Agent tools add `osint_email`,
`osint_image`, and the experimental `osint_flight`.

## Layout

- `index.js` — Host entry: HTTP routes, agent tools, service lifecycle.
- `client.js` — browser module: `sidebar.panellist` entry and `main` page.
- `lib/` — engine wrapper, site pack, validation, run storage, service.
- `data/site-pack.json` — pinned Sherlock site catalog with upstream
  false-positive exclusions removed.
- `scripts/provision-engine.sh` — reproducible engine + site-pack setup.
- `skills/sherlock/SKILL.md` — agent playbook.

## Install

1. Free disk space and run `scripts/provision-engine.sh`.
2. Install this directory as a local bundle for the `web` profile with
   `plugin_manager` `action: install_bundle` and target this directory.
3. Open **Sherlock** in the left sidebar, or ask an agent to call
   `sherlock_scan`.

Configuration lives in `cordis.patch.yml`; see the design document at
`/root/Tech projects/sherlock-dsh-framework.md` for the full contract.
