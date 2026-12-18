# Verification log — 2026-12-18/19 UTC

## Passed

- Engine: `/root/OSINT/sherlock-engine/venv/bin/sherlock --version` → `Sherlock v0.16.2`.
- Pinned site pack: 435 sites after removing 46 upstream false-positive exclusions;
  16 NSFW sites remain flagged in the pack and are excluded by default. SHA-256
  `948cd57e364dab9c99eed59ea4b0d1d74d22e92fba254c52504f2b2d7caeffe8`.
- `node --test tests/*.test.mjs`: 13/13 pass (parse, validation, argv, cancel,
  timeout, engine failure, busy, Host routes + tools).
- Real-engine scan through `SherlockService`: run `9acf0605-5d17-4178-bf23-66f9589f44b8`
  succeeded; GitHub/octocat claimed, HTTP 200.
- Live DSH agent tool path:
  - `sherlock_scan` run `bea185dc-2365-47b9-bfbd-07a4104ce57d` succeeded with GitHub/octocat claimed.
  - `sherlock_run` list/get/sites returned stored runs and site metadata.
- Installed via `plugin_manager install_bundle`; `application: applied`.
  `list_plugins` shows `include:sherlock` and `include:preset-sherlock` active.
- Static UI/UX review completed by a subagent; blocker (`ctx` scope in Page) and
  should-fix issues were addressed, then statically re-checked. `node --check`
  and acorn parse pass on `client.js`.

## Live client registration (after page refresh)

The connected DSH page was refreshed and loaded the bundle. `cordis_inspect`
reports:

- `sidebar.panellist` occupant: `{ "registrant": "sherlock", "id": "sherlock", "order": 46, "active": true }`
- `main` occupant: `{ "registrant": "sherlock", "key": "sherlock", "active": true }`

This confirms the browser module loaded, registered its stylesheet/slots, and
the sidebar launcher and main panel are wired in the live page.

## Visual verification limits

No browser-control tool is available in this environment, so I could not click
through the page, take a screenshot, or inspect the console. Still unverified
visually: actual page render, focus/screen-reader announcements, light/dark
theme and responsive layout, and export downloads. The static UI/UX review and
code checks cover those paths as far as this environment allows.
