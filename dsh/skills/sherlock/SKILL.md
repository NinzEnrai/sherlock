---
name: sherlock
description: Username enumeration with Sherlock — when to use it, how to run bounded scans through the sherlock_scan and sherlock_run tools, how to read statuses, and how to report results.
whenToUse: When you have one or more usernames and need a reproducible first-pass list of public sites where a profile may exist, or when the user asks to check a username across social platforms.
---

# Sherlock username checks

## Scope and stance

Use Sherlock only for legitimate, authorized public-source research. Before
starting a run, confirm the user has a legitimate purpose or authorization;
store a short purpose with the run. Sherlock probes public profile URLs without
logging in, bypassing paywalls, or collecting leaked credentials. Do not use it
to harass, stalk, dox, or track a person without a lawful basis.

A Sherlock hit means "this public profile URL looked present under the site's
current rule." It does **not** prove identity, ownership, or that the account is
active. `Unknown`, `WAF`, and `Illegal` are not `Available`.

## Workflow

1. Clarify the username(s) and the purpose. Keep to a small set (usually one
   username; the Host caps it).
2. For a first pass, omit `sites` to check all non-NSFW sites. For a faster or
   narrower pass, find exact site names with `sherlock_run action=sites
   query=<text>` and pass them as `sites`.
3. Call `sherlock_scan` with the usernames, a short `purpose`,
   `acknowledgeAuthorized: true`, and `waitSeconds`. The tool returns the run
   id, status, counts, and bounded claimed hits.
4. If the run is still running, call `sherlock_run action=get id=<runId>` to
   poll; use `status` to inspect `unknown`/`waf`/`illegal` rows when the claimed
   count is zero or confusing. Cancel with `sherlock_run action=cancel`.
5. Corroborate claimed hits through independent sources (the OSINT expert
   catalog and its workflow are good for this). Do not report a claimed hit as
   "the person" without corroboration.
6. Report: summary, run id, usernames, site coverage/counts, a table of claimed
   hits with URLs, status caveats, gaps, and next steps.

## Reading the counts

- `claimed` — the site's rule matched a public profile URL. Treat as a lead.
- `available` — the site's rule matched its "not found" signature.
- `unknown` — error, timeout, unusable response, or an unrecognised status.
- `waf` — an anti-bot/firewall page was detected; coverage is incomplete.
- `illegal` — the username failed the site's own username regex; that site was
  not actually checked.

Never describe a scan as exhaustive: sites change, block automated requests,
and are limited to the latency/timeout chosen.

## Do not

- Do not claim identity or ownership from a claimed hit alone.
- Do not use NSFW sites unless the Host allows it and the users explicitly opt in.
- Do not use Sherlock to collect passwords, hashes, stealer logs, or other
  non-public data.
- Do not edit the pinned site pack or engine just to get a desired result.
