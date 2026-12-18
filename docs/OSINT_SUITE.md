# OSINT suite (fork extensions)

The `osint_suite` package lives alongside `sherlock_project` in this fork. It
adds public-source providers without changing the username engine.

## Install / run from a checkout

```bash
# from the repository root, using an environment with Sherlock's deps
python -m osint_suite email alice@example.com --json
python -m osint_suite image ./photo.jpg --json
python -m osint_suite flight --observer 0,0,0 --altitude-m 1000 --elevation-angle 45 --bearing 90 --json
python -m osint_suite username --site GitHub octocat   # forwards to Sherlock
```

After installing the package (`pip install -e .`), the console script is
`osint`.

Pass `--save` to any provider command to write the JSON result under
`~/.local/share/osint-suite/runs/<timestamp>-<provider>-<id>/result.json`
(override the directory with `OSINT_SUITE_RUNS_DIR`). `--json` keeps stdout
machine-readable; the saved-path note goes to stderr.

## `osint email`

Safe public-source pivot:

- syntax validation and DNS resolution;
- Gravatar lookup using the MD5 hash only (the raw address is not sent);
- optional Have I Been Pwned breach **names** when `HIBP_API_KEY` is set
  (`--hibp-key-env` changes the environment variable name);
- addresses are masked in reports by default (`--no-redact` opts out).

The provider never requests or stores breach passwords, hashes, stealer logs,
session cookies, or "sign up to unmask" data. HIBP is only called over HTTPS
with the API key from the environment; the key is never printed or stored.

## `osint image`

Local-first evidence pack:

- SHA-256 and size;
- EXIF metadata and embedded GPS when Pillow can read it;
- local OCR through the `tesseract` binary when installed;
- manual reverse-image-search links (no automatic upload — `external_upload` is
  always `false`);
- optional future vision providers are deliberately outside the default path.

## `osint username`

Forwards arguments to `python -m sherlock_project`, so the fork's new flags
(`--output-json`, `--progress-json`, `--workers`, `--request-delay`) work with
the same command.

## `osint flight` (experimental spike)

Geometry solver for an aircraft observed overhead:

- observer is `lat,lon,elevation_m` (elevation above mean sea level);
- supply exactly one of `--altitude-m` / `--altitude-ft` and exactly one of
  `--elevation-angle` (degrees above horizon) / `--slant-distance-m`;
- `--bearing` is degrees clockwise from north;
- output is a **candidate ground point** with assumptions and a low-confidence
  finding. It is not a live tracker.

`osint_suite.providers.aviation.fetch_opensky_states(...)` is an optional
bounding-box helper for OpenSky state vectors (caller must respect OpenSky's
terms and rate limits); it is not wired into automatic tracking.

## Design rules

- Providers return the shared `Finding`/`RunResult` schema from
  `osint_suite.findings`.
- No credentials, tokens, or API keys go into findings, logs, or reports.
- Anything requiring an external upload or a paid API is opt-in and explicit.

## What this does not do

- No breach passwords, hashes, stealer logs, session cookies, or
  "sign up to unmask" lookups.
- No login, paywall, or CAPTCHA bypass.
- No automatic image upload to reverse-search or vision services.
- No live aircraft tracking; the flight command is a single observation
  geometry estimate only.

## DSH plugin

The `dsh/` directory in this repository is the DeepSeek Harness bundle
`@dsh-local/sherlock`: it installs the sidebar page for username scans and
adds the agent tools `sherlock_scan`, `sherlock_run`, `osint_email`,
`osint_image`, and `osint_flight`. It calls this repository's `osint_suite`
CLI for the extra providers and the installed Sherlock binary for username
scans. The sidebar page exposes **Username**, **Email**, and **Image** tabs;
the flight solver remains an agent tool only while it is experimental.
