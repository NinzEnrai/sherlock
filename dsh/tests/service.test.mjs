import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeConfig } from '../lib/config.js'
import { loadSitePack } from '../lib/site-pack.js'
import { SherlockService } from '../lib/service.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fakeEngine = path.join(root, 'tests', 'fixtures', 'fake-sherlock.mjs')
const packPath = path.join(root, 'data', 'site-pack.json')
const metaPath = path.join(root, 'data', 'site-pack.meta.json')
const pack = loadSitePack(packPath, metaPath)

await chmod(fakeEngine, 0o755)

const consent = { authorized: true, purpose: 'unit-test run' }
const body = { usernames: ['octocat'], sites: ['GitHub'], timeoutSec: 15, consent }

async function setup(overrides = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sherlock-test-'))
  const config = normalizeConfig({
    engineBin: fakeEngine,
    sitePack: packPath,
    runsDir: dir,
    ...overrides,
  })
  const service = new SherlockService({ config, pack })
  return { dir, config, service }
}

test('engine status and successful run produce normalized stored results', async () => {
  const { dir, service } = await setup()
  try {
    const status = await service.status()
    assert.equal(status.engine.ok, true)
    assert.equal(status.engine.version, '0.16.2')
    assert.equal(status.sitePack.ok, true)
    assert.equal(status.activeRunId, null)

    delete process.env.FAKE_MODE
    delete process.env.FAKE_DELAY_MS
    const started = await service.startRun(body, { requestedBy: 'ui' })
    assert.equal(started.status === 'queued' || started.status === 'running' || started.status === 'succeeded', true)
    const run = await service.waitForRun(started.id, 5000)
    assert.equal(run.status, 'succeeded')
    assert.deepEqual(run.counts, { claimed: 1, available: 1, unknown: 1, waf: 0, illegal: 0 })
    assert.equal(run.results.length, 3)
    assert.equal(run.results[0].status, 'claimed')
    assert.equal(run.consent.purpose, 'unit-test run')
    assert.equal(run.engine.version, '0.16.2')
    assert.ok(existsSync(path.join(dir, started.id, 'meta.json')))
    assert.ok(existsSync(path.join(dir, started.id, 'result.json')))
    assert.ok(existsSync(path.join(dir, started.id, 'raw', 'octocat.csv')))
    assert.match(await readFile(path.join(dir, started.id, 'logs', 'stdout.log'), 'utf8'), /Checking username/)
    const runs = await service.listRuns(10)
    assert.equal(runs.length, 1)
    assert.equal(runs[0].id, started.id)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a second start while busy returns BUSY', async () => {
  const { dir, service } = await setup()
  delete process.env.FAKE_MODE
  process.env.FAKE_DELAY_MS = '500'
  try {
    const first = await service.startRun(body, { requestedBy: 'ui' })
    await assert.rejects(() => service.startRun(body, { requestedBy: 'ui' }), (error) => error.code === 'BUSY' && error.status === 409)
    const done = await service.waitForRun(first.id, 5000)
    assert.equal(done.status, 'succeeded')
  } finally {
    delete process.env.FAKE_DELAY_MS
    await rm(dir, { recursive: true, force: true })
  }
})

test('cancel stops the active run and leaves a cancelled record', async () => {
  const { dir, service } = await setup()
  process.env.FAKE_MODE = 'hang'
  try {
    const started = await service.startRun(body, { requestedBy: 'tool' })
    assert.equal(service.active?.id, started.id)
    const cancelled = await service.cancelRun(started.id)
    assert.equal(cancelled.status, 'cancelled')
    assert.equal(cancelled.error, 'Cancelled by user.')
    assert.equal(service.active, null)
    assert.equal((await service.listRuns(10))[0].status, 'cancelled')
  } finally {
    delete process.env.FAKE_MODE
    await rm(dir, { recursive: true, force: true })
  }
})

test('engine failure marks the run failed with its error', async () => {
  const { dir, service } = await setup()
  process.env.FAKE_MODE = 'fail'
  try {
    const started = await service.startRun(body, { requestedBy: 'ui' })
    const run = await service.waitForRun(started.id, 5000)
    assert.equal(run.status, 'failed')
    assert.match(run.error, /exited with code 2/)
    assert.deepEqual(run.counts, { claimed: 0, available: 0, unknown: 0, waf: 0, illegal: 0 })
  } finally {
    delete process.env.FAKE_MODE
    await rm(dir, { recursive: true, force: true })
  }
})

test('a hard timeout marks the run failed', async () => {
  const { dir, config, service } = await setup()
  config.maxRunSeconds = 0.2
  process.env.FAKE_MODE = 'hang'
  try {
    const started = await service.startRun(body, { requestedBy: 'ui' })
    const run = await service.waitForRun(started.id, 5000)
    assert.equal(run.status, 'failed')
    assert.match(run.error, /exceeded/)
  } finally {
    delete process.env.FAKE_MODE
    await rm(dir, { recursive: true, force: true })
  }
})
