/**
 * Agent-facing tools over SherlockService. Plain ToolDefinition objects avoid
 * adding a runtime dependency on @deepseek-ai/dsh-tools.
 */
import { SherlockError, asInteger, isObject, parseLimit } from './validate.js'
import { emptyCounts } from './engine.js'
import { summaryOf } from './store.js'

const RESULT_STATUSES = ['claimed', 'available', 'unknown', 'waf', 'illegal', 'any']

function textRender(lines) {
  return [{ type: 'text', text: lines.join('\n') }]
}

function publicRunSummary(meta) {
  const summary = summaryOf(meta)
  return {
    runId: summary.id,
    status: summary.status,
    usernames: summary.usernames,
    counts: summary.counts,
    createdAt: summary.createdAt,
    finishedAt: summary.finishedAt,
    requestedBy: summary.requestedBy,
    purpose: summary.purpose,
    error: summary.error ?? '',
  }
}

function renderRunMeta(prefix, run) {
  const counts = run.counts ?? emptyCounts()
  const lines = [
    `${prefix} ${run.id ?? run.runId}: ${run.status}`,
    `usernames: ${(run.usernames ?? []).join(', ')}`,
    `counts: claimed ${counts.claimed}, available ${counts.available}, unknown ${counts.unknown}, waf ${counts.waf}, illegal ${counts.illegal}`,
  ]
  if (run.error) lines.push(`error: ${run.error}`)
  if (run.engine?.version) lines.push(`engine: ${run.engine.version} · site pack ${run.engine.sitePackSha256?.slice(0, 12) ?? 'unknown'}`)
  return lines
}

function scanParameters() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      usernames: {
        type: 'array',
        items: { type: 'string' },
        description: 'One to five usernames to check (letters, digits, dot, underscore, hyphen).',
      },
      sites: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional subset of exact Sherlock site names. Omit to check all non-NSFW sites.',
      },
      includeNsfw: {
        type: 'boolean',
        description: 'Opt in to NSFW sites. Requires Host config allowNsfw=true.',
      },
      timeoutSec: {
        type: 'integer',
        description: 'Per-request timeout in seconds, 5-120 (default from Host config).',
      },
      purpose: {
        type: 'string',
        description: 'Short reason for the lookup (3-200 chars). Recorded in run history.',
      },
      acknowledgeAuthorized: {
        type: 'boolean',
        description: 'Must be true: you have a legitimate purpose or authorization for this lookup.',
      },
      waitSeconds: {
        type: 'integer',
        description: 'How long to wait for completion before returning a run id, 0-120 (default 30).',
      },
    },
    required: ['usernames', 'purpose', 'acknowledgeAuthorized'],
  }
}

const scanOutputSchema = {
  type: 'object',
  properties: {
    runId: { type: 'string' },
    status: { type: 'string' },
    usernames: { type: 'array', items: { type: 'string' } },
    counts: { type: 'object' },
    claimed: { type: 'array' },
    claimedTotal: { type: 'integer' },
    claimedTruncated: { type: 'boolean' },
    runDir: { type: 'string' },
    error: { type: 'string' },
  },
  required: ['runId', 'status', 'usernames', 'counts', 'claimed', 'claimedTotal', 'claimedTruncated', 'runDir'],
}

const runParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    action: {
      type: 'string',
      enum: ['get', 'list', 'cancel', 'sites'],
      description: 'get: one run; list: recent runs; cancel: stop the active run; sites: site names for sherlock_scan.',
    },
    id: { type: 'string', description: 'Run id (UUID) for get or cancel.' },
    status: {
      type: 'string',
      enum: RESULT_STATUSES,
      description: 'Result status filter for get (default claimed; use any for all rows).',
    },
    limit: { type: 'integer', description: 'Bounded row count (get default 20, list default 10, sites default 50).' },
    query: { type: 'string', description: 'Case-insensitive site-name substring for action=sites.' },
  },
  required: ['action'],
}

const runOutputSchema = {
  type: 'object',
  properties: {
    action: { type: 'string' },
    ok: { type: 'boolean' },
    run: { type: 'object' },
    results: { type: 'array' },
    runs: { type: 'array' },
    sites: { type: 'array' },
    totalMatches: { type: 'integer' },
    truncated: { type: 'boolean' },
    error: { type: 'string' },
  },
  required: ['action', 'ok'],
}

/**
 * Register sherlock_scan and sherlock_run on the Host tool registry.
 */
export function registerTools(ctx, service) {
  const scanTool = {
    name: 'sherlock_scan',
    description:
      'Check one or more usernames across Sherlock-supported sites. Starts a scan, optionally waits, and returns the run id, counts, and bounded claimed-site hits. Use only for authorized public-source research; a claimed hit does not prove identity or ownership.',
    parameters: scanParameters(),
    output: {
      schema: scanOutputSchema,
      render(_args, value) {
        const counts = value.counts ?? emptyCounts()
        const lines = [
          `Sherlock run ${value.runId}: ${value.status}`,
          `usernames: ${value.usernames.join(', ')}`,
          `counts: claimed ${counts.claimed}, available ${counts.available}, unknown ${counts.unknown}, waf ${counts.waf}, illegal ${counts.illegal}`,
        ]
        if (value.error) lines.push(`error: ${value.error}`)
        if (value.claimedTotal > 0) {
          lines.push(`claimed hits (${value.claimedTotal}${value.claimedTruncated ? `, showing ${value.claimed.length}` : ''}):`)
          for (const row of value.claimed) lines.push(`- ${row.site}: ${row.url}`)
        } else if (value.status === 'succeeded') {
          lines.push('No claimed hits in this run.')
        }
        lines.push(`Full results: sherlock_run action=get id=${value.runId}`)
        lines.push(`Run folder: ${value.runDir}`)
        return textRender(lines)
      },
    },
    async execute(args, exec) {
      if (!isObject(args)) throw new SherlockError('INVALID_INPUT', 'Tool arguments must be an object.')
      const waitSeconds = asInteger(args.waitSeconds, 'waitSeconds', { min: 0, max: 120, fallback: 30 })
      const body = {
        usernames: args.usernames,
        sites: args.sites === undefined ? null : args.sites,
        includeNsfw: args.includeNsfw === true,
        timeoutSec: args.timeoutSec,
        consent: {
          authorized: args.acknowledgeAuthorized === true,
          purpose: args.purpose,
        },
      }
      const started = await service.startRun(body, { requestedBy: 'tool' })
      let run = started
      if (waitSeconds > 0) {
        if (exec?.signal?.aborted) throw new SherlockError('ABORTED', 'Tool call was cancelled.', 499)
        run = await service.waitForRun(started.id, waitSeconds * 1000, exec?.signal)
        if (exec?.signal?.aborted) throw new SherlockError('ABORTED', 'Tool call was cancelled.', 499)
      }
      const results = Array.isArray(run.results) ? run.results : []
      const claimedRows = results.filter((row) => row.status === 'claimed')
      const cap = 25
      const claimed = claimedRows.slice(0, cap).map((row) => ({
        site: row.site,
        url: row.url,
        username: row.username,
        httpStatus: row.httpStatus,
      }))
      return {
        runId: run.id,
        status: run.status,
        usernames: run.usernames ?? [],
        counts: run.counts ?? emptyCounts(),
        claimed,
        claimedTotal: claimedRows.length,
        claimedTruncated: claimedRows.length > cap,
        runDir: service.store.runDir(run.id),
        error: run.error ?? '',
      }
    },
  }

  const runTool = {
    name: 'sherlock_run',
    description:
      'Read or manage Sherlock runs: get one run with filtered results, list recent runs, cancel the active run, or list/search site names for sherlock_scan.',
    parameters: runParameters,
    output: {
      schema: runOutputSchema,
      render(_args, value) {
        const lines = [`sherlock_run: ${value.action}`]
        if (value.error) lines.push(`error: ${value.error}`)
        if (value.run) lines.push(...renderRunMeta('run', value.run))
        if (value.runs) {
          if (value.runs.length === 0) lines.push('No runs yet.')
          for (const run of value.runs) {
            lines.push(`- ${run.runId} ${run.status} · ${run.usernames.join(', ')} · claimed ${run.counts.claimed}`)
          }
        }
        if (value.results) {
          lines.push(`matching rows: ${value.totalMatches}${value.truncated ? ' (truncated)' : ''}`)
          for (const row of value.results) lines.push(`- [${row.status}] ${row.site} ${row.username ? `(${row.username}) ` : ''}${row.url}`)
        }
        if (value.sites) {
          lines.push(`sites: ${value.totalMatches}${value.truncated ? ' (showing first ' + value.sites.length + ')' : ''}`)
          for (const site of value.sites) lines.push(`- ${site.name}${site.nsfw ? ' [NSFW]' : ''} — ${site.urlMain}`)
        }
        return textRender(lines)
      },
    },
    async execute(args) {
      if (!isObject(args)) throw new SherlockError('INVALID_INPUT', 'Tool arguments must be an object.')
      const action = args.action
      if (action === 'get') {
        if (typeof args.id !== 'string') throw new SherlockError('INVALID_INPUT', 'id is required for action=get.')
        const status = args.status === undefined ? 'claimed' : args.status
        if (!RESULT_STATUSES.includes(status)) {
          throw new SherlockError('INVALID_INPUT', 'status must be claimed, available, unknown, waf, illegal, or any.')
        }
        const limit = parseLimit(args.limit, 20, 50)
        const run = await service.getRun(args.id)
        const all = Array.isArray(run.results) ? run.results : []
        const filtered = status === 'any' ? all : all.filter((row) => row.status === status)
        const rows = filtered.slice(0, limit)
        return {
          action,
          ok: true,
          run: {
            runId: run.id,
            status: run.status,
            usernames: run.usernames ?? [],
            counts: run.counts ?? emptyCounts(),
            createdAt: run.createdAt,
            finishedAt: run.finishedAt,
            purpose: run.purpose ?? run.consent?.purpose ?? '',
            error: run.error ?? '',
            engine: run.engine ?? {},
            options: run.options ?? {},
          },
          results: rows.map((row) => ({
            username: row.username,
            site: row.site,
            status: row.status,
            url: row.url,
            httpStatus: row.httpStatus,
            responseTimeSec: row.responseTimeSec,
          })),
          totalMatches: filtered.length,
          truncated: filtered.length > rows.length,
        }
      }
      if (action === 'list') {
        const limit = parseLimit(args.limit, 10, 50)
        const runs = await service.listRuns(limit)
        return { action, ok: true, runs: runs.map(publicRunSummary) }
      }
      if (action === 'cancel') {
        if (typeof args.id !== 'string') throw new SherlockError('INVALID_INPUT', 'id is required for action=cancel.')
        const run = await service.cancelRun(args.id)
        return {
          action,
          ok: true,
          run: {
            runId: run.id,
            status: run.status,
            usernames: run.usernames ?? [],
            counts: run.counts ?? emptyCounts(),
            error: run.error ?? '',
          },
        }
      }
      if (action === 'sites') {
        const limit = parseLimit(args.limit, 50, 100)
        const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const all = service.sites().sites
        const filtered = query === ''
          ? all
          : all.filter((site) => `${site.name} ${site.urlMain}`.toLowerCase().includes(query))
        const rows = filtered.slice(0, limit)
        return {
          action,
          ok: true,
          sites: rows.map((site) => ({ name: site.name, urlMain: site.urlMain, nsfw: site.nsfw, errorType: site.errorType })),
          totalMatches: filtered.length,
          truncated: filtered.length > rows.length,
        }
      }
      throw new SherlockError('INVALID_INPUT', 'action must be get, list, cancel, or sites.')
    },
  }

  ctx.effect(() => ctx.tools.register(scanTool), 'sherlock: tool sherlock_scan')
  ctx.effect(() => ctx.tools.register(runTool), 'sherlock: tool sherlock_run')
}
