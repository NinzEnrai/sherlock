# Verification log — 2026-12-18/19 UTC

## Passed

- Engine: `/root/OSINT/sherlock-engine/venv/bin/sherlock --version` → `Sherlock v0.16.2`.
- Pinned site pack: 435 sites after removing 46 upstream false-positive exclusions;
  16 NSFW sites remain flagged in the pack and are excluded by default. SHA-256
  `948cd57e364dab9c99eed59ea4b0d1d74d22e92fba254c52504f2b2d7caeffe8`.
- `node --test tests/*.test.mjs`: 14/14 pass (parse, validation, argv, JSON
  report, cancel, timeout, engine failure, busy, Host routes + tools).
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

## Live browser verification (2026-12-19, Playwright + Chromium)

A Playwright browser session was authenticated to the local DSH Web GUI and
exercised the installed bundle:

- Sidebar **Sherlock** entry opens the page; **Username / Email / Image** tabs
  are present and clickable.
- Username tab: selected custom site GitHub, supplied an authorized purpose,
  ran a scan, and displayed `1 of 1 rows` — GitHub/octocat **Claimed**,
  HTTP 200, with URL. The previous misleading “Another scan is running”
  warning during the user's own run is gone.
- Email tab: `alice@example.com` with Gravatar/DNS off returned
  `email · a***@example.com`, **No findings**, and source-check states.
- Image tab: `/tmp/dsh-verify.png` with OCR off returned `image · dsh-verify.png`,
  SHA-256 finding, manual reverse-search links, and **External uploads are
  disabled for this provider.**
- Username result exports: **Export JSON** downloaded
  `sherlock-octocat-a486bf5d.json` with one result; **Export CSV** downloaded
  `sherlock-octocat-a486bf5d.csv` with the expected `username,site,status,...`
  header and octocat/GitHub/claimed row.
- No console errors other than the unrelated DSH devtools inspector WebSocket
  403s (filtered).

Screenshots were captured during the check (not committed; local `/tmp` only).
The Host entry was moved from `index.js` to `host.js` (with `index.js` kept as a
re-export) so a reinstall loaded the new Host route code without restarting
the running DSH process.

## Live client registration (after page refresh)

The connected DSH page was refreshed and loaded the bundle. `cordis_inspect`
reports:

- `sidebar.panellist` occupant: `{ "registrant": "sherlock", "id": "sherlock", "order": 46, "active": true }`
- `main` occupant: `{ "registrant": "sherlock", "key": "sherlock", "active": true }`

This confirms the browser module loaded, registered its stylesheet/slots, and
the sidebar launcher and main panel are wired in the live page.

## Remaining limits

Verified visually are layout, tab switching, form submission, result
rendering, and JSON/CSV downloads. Not exhaustively verified: keyboard focus
order/screen-reader announcements, light/dark theme, and narrow responsive
widths. The image tab takes an absolute path on the DSH host; there is no
browser file upload yet.
