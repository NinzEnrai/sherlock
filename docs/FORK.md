# Fork additions

This fork keeps upstream Sherlock's username engine and site manifest intact,
and adds machine-readable output and dispatch controls needed by the DSH
OSINT suite.

## Added CLI flags

- `--output-json` writes `<username>.json` (or `--folderoutput/<username>.json`,
  or the `--output` path) next to the existing TXT/CSV/XLSX reports. The JSON
  contains `username`, `generated_at`, `engine_version`, `site_count`,
  `counts` for all statuses, and `results` rows (`site`, `url_main`, `url`,
  `status`, `http_status`, `response_time_s`, `context`). Without
  `--print-all`, `results` is filtered to claimed rows; `counts` always covers
  every queried site.
- `--progress-json FILE` appends JSON Lines events (`run_start`, `user_start`,
  `site_result`, `run_complete`) that are flushed per event.
- `--workers N` caps the request worker pool (previously fixed at 20).
- `--request-delay SECONDS` spaces request dispatches for gentler scans.

These changes are intentionally additive and backward compatible. The planned
OSINT-suite providers (email, image evidence, optional ADS-B) live outside
this package so the username engine stays small and upstream-syncable.
