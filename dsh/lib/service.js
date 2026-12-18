/**
 * SherlockService: one implementation shared by browser routes and agent tools.
 */
import { randomUUID } from 'node:crypto'
import { buildSherlockArgs, checkEngine, countStatuses, emptyCounts, readRawResults, runEngineProcess } from './engine.js'
import { RunStore, summaryOf } from './store.js'
import { allowedSiteCount, publicSites } from './site-pack.js'
import { parseLimit, SherlockError, validateRunId, validateRunRequest } from './validate.js'

const ACTIVE_STATUSES = new Set(['queued', 'running'])

function nowIso() {
  return new Date().toISOString()
}

function tail(text, max = 600) {
  const value = String(text ?? '').trim()
  return value.length > max ? `…${value.slice(-max)}` : value
}

export class SherlockService {
  constructor({ config, pack, packError = null }) {
    this.config = config
    this.pack = pack
    this.packError = pack === null ? (packError?.message ?? 'Site pack is not loaded.') : ''
    this.store = new RunStore(config.runsDir)
    this.active = null
    this.engineResult = null
  }

  /** Cached engine version probe; failed probes are retried next time. */
  async engineStatus() {
    if (this.engineResult?.ok) return this.engineResult
    const expectedVersion = this.pack?.meta?.engineVersion ?? null
    this.engineResult = await checkEngine(this.config.engineBin, expectedVersion)
    return this.engineResult
  }

  packStatus() {
    if (!this.pack) {
      return { ok: false, error: this.packError, siteCount: 0, nsfwCount: 0, sha256: '', engineVersion: null, generatedAt: null }
    }
    return {
      ok: true,
      error: '',
      siteCount: this.pack.siteCount,
      nsfwCount: this.pack.nsfwCount,
      sha256: this.pack.sha256,
      engineVersion: this.pack.meta.engineVersion,
      generatedAt: this.pack.meta.generatedAt ?? null,
    }
  }

  async status() {
    const engine = await this.engineStatus()
    let activeRun = null
    if (this.active !== null) {
      try {
        activeRun = summaryOf(await this.store.readMeta(this.active.id))
      } catch {
        activeRun = null
      }
    }
    return {
      engine,
      sitePack: this.packStatus(),
      allowedSiteCount: this.pack ? allowedSiteCount(this.pack, false) : 0,
      allowNsfw: this.config.allowNsfw,
      limits: {
        maxUsernames: this.config.maxUsernames,
        defaultTimeoutSec: this.config.defaultTimeoutSec,
        maxRunSeconds: this.config.maxRunSeconds,
        maxConcurrentRuns: this.config.maxConcurrentRuns,
      },
      activeRunId: this.active?.id ?? null,
      activeRun,
    }
  }

  sites() {
    if (!this.pack) {
      throw new SherlockError('SITE_PACK_INVALID', this.packError, 503)
    }
    return { sites: publicSites(this.pack), total: this.pack.siteCount, nsfwCount: this.pack.nsfwCount }
  }

  async startRun(body, { requestedBy = 'ui' } = {}) {
    if (!this.pack) {
      throw new SherlockError('SITE_PACK_INVALID', this.packError, 503)
    }
    const request = validateRunRequest(body, this.config, this.pack)
    if (this.active !== null) {
      throw new SherlockError('BUSY', 'Another Sherlock scan is already running. Wait for it to finish or cancel it.', 409)
    }
    const engine = await this.engineStatus()
    if (!engine.ok) {
      throw new SherlockError('ENGINE_UNAVAILABLE', engine.message || 'Sherlock engine is unavailable.', 503)
    }
    if (this.active !== null) {
      throw new SherlockError('BUSY', 'Another Sherlock scan is already running. Wait for it to finish or cancel it.', 409)
    }

    const id = randomUUID()
    const createdAt = nowIso()
    const meta = {
      id,
      status: 'queued',
      createdAt,
      startedAt: null,
      finishedAt: null,
      requestedBy: requestedBy === 'tool' ? 'tool' : 'ui',
      purpose: request.consent.purpose,
      consent: request.consent,
      usernames: request.usernames,
      options: {
        sites: request.sites,
        includeNsfw: request.includeNsfw,
        timeoutSec: request.timeoutSec,
        proxyConfigured: this.config.proxy !== null,
      },
      engine: {
        version: engine.version,
        sitePackVersion: this.pack.meta.engineVersion,
        sitePackSha256: this.pack.sha256,
        siteCount: this.pack.siteCount,
      },
      counts: emptyCounts(),
      error: null,
    }

    await this.store.createRun(meta)
    const controller = new AbortController()
    const active = { id, controller, promise: null }
    this.active = active
    active.promise = this.executeRun(meta, request, controller)
      .catch(async (error) => {
        await this.markFailed(id, error)
      })
      .finally(() => {
        if (this.active === active) this.active = null
      })
    return this.getRun(id)
  }

  async executeRun(meta, request, controller) {
    const id = meta.id
    const running = { ...meta, status: 'running', startedAt: nowIso() }
    await this.store.writeMeta(running)

    const args = buildSherlockArgs({
      packPath: this.config.sitePack,
      usernames: request.usernames,
      sites: request.sites,
      includeNsfw: request.includeNsfw,
      timeoutSec: request.timeoutSec,
      proxy: this.config.proxy,
      rawDir: this.store.rawDir(id),
    })
    const outcome = await runEngineProcess({
      engineBin: this.config.engineBin,
      args,
      cwd: this.store.runDir(id),
      timeoutMs: this.config.maxRunSeconds * 1000,
      signal: controller.signal,
    })

    try {
      await this.store.writeLog(id, 'stdout.log', outcome.stdout)
      await this.store.writeLog(id, 'stderr.log', outcome.stderr)
    } catch {
      /* logs are best-effort; the result files are authoritative */
    }

    if (controller.signal.aborted) {
      const finishedAt = nowIso()
      const counts = emptyCounts()
      await this.store.writeResult(id, { id, generatedAt: finishedAt, usernames: request.usernames, counts, results: [] })
      await this.store.writeMeta({ ...running, status: 'cancelled', finishedAt, counts, error: 'Cancelled by user.' })
      return
    }
    if (outcome.timedOut) {
      throw new SherlockError('TIMEOUT', `Scan exceeded ${this.config.maxRunSeconds}s and was stopped.`, 504)
    }
    if (outcome.error !== '') {
      throw new SherlockError('ENGINE_SPAWN', `Could not start Sherlock: ${outcome.error}`, 502)
    }
    if (outcome.code !== 0) {
      const detail = tail(outcome.stderr || outcome.stdout)
      throw new SherlockError('ENGINE_EXIT', `Sherlock exited with code ${outcome.code}${detail ? `: ${detail}` : '.'}`, 502)
    }

    const results = await readRawResults(this.store.rawDir(id), request.usernames)
    const counts = countStatuses(results)
    const finishedAt = nowIso()
    await this.store.writeResult(id, { id, generatedAt: finishedAt, usernames: request.usernames, counts, results })
    await this.store.writeMeta({ ...running, status: 'succeeded', finishedAt, counts, error: null })
  }

  async markFailed(id, error) {
    let meta
    try {
      meta = await this.store.readMeta(id)
    } catch {
      return
    }
    if (meta.status === 'succeeded' || meta.status === 'cancelled') return
    const finishedAt = nowIso()
    const message = error instanceof SherlockError ? error.message : (error?.message ?? String(error))
    try {
      await this.store.writeResult(id, {
        id,
        generatedAt: finishedAt,
        usernames: meta.usernames ?? [],
        counts: meta.counts ?? emptyCounts(),
        results: [],
      })
      await this.store.writeMeta({ ...meta, status: 'failed', finishedAt, error: message })
    } catch {
      /* best-effort: the original error is still surfaced by the tool or status */
    }
  }

  async waitForRun(id, waitMs, signal) {
    validateRunId(id)
    if (this.active?.id === id && waitMs > 0) {
      let timer
      let onAbort
      const timeout = new Promise((resolve) => {
        timer = setTimeout(resolve, waitMs)
        if (signal) {
          if (signal.aborted) {
            resolve()
          } else {
            onAbort = () => resolve()
            signal.addEventListener('abort', onAbort, { once: true })
          }
        }
      })
      try {
        await Promise.race([this.active.promise, timeout])
      } finally {
        clearTimeout(timer)
        if (onAbort) signal.removeEventListener('abort', onAbort)
      }
    }
    return this.getRun(id)
  }

  async cancelRun(id) {
    validateRunId(id)
    if (this.active?.id !== id) {
      const meta = await this.store.readMeta(id).catch(() => null)
      if (meta !== null && !ACTIVE_STATUSES.has(meta.status)) return this.getRun(id)
      throw new SherlockError('NOT_RUNNING', 'That run is not currently running.', 409)
    }
    this.active.controller.abort()
    await this.active.promise
    return this.getRun(id)
  }

  async getRun(id) {
    validateRunId(id)
    try {
      return await this.store.getRun(id)
    } catch (error) {
      if (error?.code === 'ENOENT') throw new SherlockError('RUN_NOT_FOUND', 'Run not found.', 404)
      throw error
    }
  }

  async listRuns(limit) {
    return this.store.listRuns(parseLimit(limit, 20, 50))
  }

  shutdown() {
    this.active?.controller.abort()
  }
}
