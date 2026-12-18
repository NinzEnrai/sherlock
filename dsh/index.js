/**
 * Sherlock Host plugin.
 *
 * Exposes:
 *  - GET  /api/sherlock/status           engine/pack health and active run
 *  - GET  /api/sherlock/sites            site list for the picker
 *  - GET  /api/sherlock/runs             recent run summaries
 *  - POST /api/sherlock/runs             start a run
 *  - GET  /api/sherlock/run?id=...       one run with results
 *  - POST /api/sherlock/run/cancel       cancel the active run
 *  - POST /api/sherlock/suite/email      safe public-source email pivot
 *  - POST /api/sherlock/suite/image      local-first image evidence pack
 *  - tools sherlock_scan and sherlock_run over the same SherlockService
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { normalizeConfig } from './lib/config.js'
import { loadSitePack } from './lib/site-pack.js'
import { SherlockService } from './lib/service.js'
import { SherlockError, asInteger, parseLimit, validateRunId } from './lib/validate.js'
import { registerTools } from './lib/tools.js'
import { registerSuiteTools } from './lib/suite-tools.js'
import { runSuiteJson } from './lib/suite.js'

export const name = 'sherlock'
export const inject = ['connection', 'tools']

const MAX_BODY_BYTES = 64 * 1024

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function errorResponse(error) {
  if (error instanceof SherlockError) {
    return json({ ok: false, error: { code: error.code, message: error.message } }, error.status ?? 400)
  }
  console.error('[sherlock] request failed:', error)
  return json({ ok: false, error: { code: 'INTERNAL', message: 'The Sherlock plugin could not complete that request.' } }, 500)
}

async function readJsonBody(request) {
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) {
    throw new SherlockError('BODY_TOO_LARGE', 'Request body is too large.', 413)
  }
  if (text.trim() === '') {
    throw new SherlockError('INVALID_JSON', 'Request body must be JSON.', 400)
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new SherlockError('INVALID_JSON', 'Request body is not valid JSON.', 400)
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SherlockError('INVALID_JSON', 'Request body must be a JSON object.', 400)
  }
  return parsed
}

function queryOf(request) {
  try {
    return new URL(request.url).searchParams
  } catch {
    return new URLSearchParams()
  }
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)

  let pack = null
  let packError = null
  try {
    pack = loadSitePack(config.sitePack, config.sitePackMeta)
  } catch (error) {
    packError = error
    console.warn('[sherlock] site pack unavailable:', error.message)
  }

  const service = new SherlockService({ config, pack, packError })
  ctx.effect(() => () => service.shutdown(), 'sherlock: stop active scan on unload')

  const registerRoute = (path, methods, handler) => {
    ctx.effect(() => ctx.connection.fetch.register({
      path,
      methods,
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          return await handler(request)
        } catch (error) {
          return errorResponse(error)
        }
      },
    }), `sherlock: route ${path}`)
  }

  registerRoute('/api/sherlock/status', ['GET'], async () => {
    return json({ ok: true, ...(await service.status()) })
  })

  registerRoute('/api/sherlock/sites', ['GET'], async () => {
    return json({ ok: true, ...service.sites() })
  })

  registerRoute('/api/sherlock/runs', ['GET', 'POST'], async (request) => {
    if (request.method === 'GET') {
      const params = queryOf(request)
      const runs = await service.listRuns(parseLimit(params.get('limit'), 20, 50))
      return json({ ok: true, runs })
    }
    if (request.method === 'POST') {
      const body = await readJsonBody(request)
      const run = await service.startRun(body, { requestedBy: 'ui' })
      return json({ ok: true, run }, 201)
    }
    return json({ ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } }, 405)
  })

  registerRoute('/api/sherlock/run', ['GET'], async (request) => {
    const id = queryOf(request).get('id')
    validateRunId(id)
    const run = await service.getRun(id)
    return json({ ok: true, run })
  })

  registerRoute('/api/sherlock/run/cancel', ['POST'], async (request) => {
    const body = await readJsonBody(request)
    validateRunId(body.id)
    const run = await service.cancelRun(body.id)
    return json({ ok: true, run })
  })

  registerRoute('/api/sherlock/suite/email', ['POST'], async (request) => {
    const body = await readJsonBody(request)
    if (typeof body.address !== 'string' || body.address.trim() === '') {
      throw new SherlockError('INVALID_INPUT', 'address is required.')
    }
    const timeoutSec = asInteger(body.timeoutSec, 'timeoutSec', { min: 1, max: 60, fallback: 10 })
    const args = ['email', body.address.trim(), '--json', '--timeout', String(timeoutSec)]
    if (body.includeGravatar === false) args.push('--no-gravatar')
    if (body.includeDns === false) args.push('--no-dns')
    const result = await runSuiteJson({
      python: config.suitePython,
      repo: config.suiteRepo,
      args,
      timeoutMs: Math.min(config.suiteTimeoutMs, timeoutSec * 1000 + 5000),
    })
    return json({ ok: true, result })
  })

  registerRoute('/api/sherlock/suite/image', ['POST'], async (request) => {
    const body = await readJsonBody(request)
    if (typeof body.path !== 'string' || body.path.trim() === '') {
      throw new SherlockError('INVALID_INPUT', 'An image path is required.')
    }
    const file = body.path.trim()
    if (!path.isAbsolute(file)) {
      throw new SherlockError('INVALID_INPUT', 'Image path must be absolute.')
    }
    if (!existsSync(file)) {
      throw new SherlockError('NOT_FOUND', 'Image file does not exist.', 404)
    }
    const timeoutSec = asInteger(body.timeoutSec, 'timeoutSec', { min: 1, max: 300, fallback: 30 })
    const args = ['image', file, '--json', '--timeout', String(timeoutSec)]
    if (body.ocr === false) args.push('--no-ocr')
    const result = await runSuiteJson({
      python: config.suitePython,
      repo: config.suiteRepo,
      args,
      timeoutMs: Math.min(config.suiteTimeoutMs, timeoutSec * 1000 + 10000),
    })
    return json({ ok: true, result })
  })

  registerTools(ctx, service)
  registerSuiteTools(ctx, config)
}
