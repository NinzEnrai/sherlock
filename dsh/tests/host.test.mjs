import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fakeEngine = path.join(root, 'tests', 'fixtures', 'fake-sherlock.mjs')
const packPath = path.join(root, 'data', 'site-pack.json')

await chmod(fakeEngine, 0o755)

function fakeContext() {
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const ctx = {
    effect(fn) {
      const result = fn()
      if (typeof result === 'function') disposers.push(result)
      return result
    },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route)
          return () => routes.delete(route.path)
        },
      },
    },
    tools: {
      register(tool) {
        tools.set(tool.name, tool)
        return () => tools.delete(tool.name)
      },
    },
  }
  return { ctx, routes, tools, dispose: () => { for (const fn of disposers.splice(0)) fn() } }
}

async function jsonOf(response) {
  return { status: response.status, body: await response.json() }
}

test('Host apply registers routes and tools; UI routes and tool share one service', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sherlock-host-'))
  const { ctx, routes, tools, dispose } = fakeContext()
  try {
    apply(ctx, { engineBin: fakeEngine, sitePack: packPath, runsDir: dir })
    assert.deepEqual([...routes.keys()].sort(), [
      '/api/sherlock/run',
      '/api/sherlock/run/cancel',
      '/api/sherlock/runs',
      '/api/sherlock/sites',
      '/api/sherlock/status',
      '/api/sherlock/suite/email',
      '/api/sherlock/suite/image',
    ])
    assert.deepEqual([...tools.keys()].sort(), ['osint_email', 'osint_flight', 'osint_image', 'sherlock_run', 'sherlock_scan'])

    const statusRoute = routes.get('/api/sherlock/status')
    const status = await jsonOf(await statusRoute.fetch(new Request('http://dsh.test/api/sherlock/status')))
    assert.equal(status.status, 200)
    assert.equal(status.body.ok, true)
    assert.equal(status.body.engine.ok, true)
    assert.equal(status.body.sitePack.siteCount, 435)

    const scan = tools.get('sherlock_scan')
    const scanValue = await scan.execute({
      usernames: ['octocat'],
      sites: ['GitHub'],
      purpose: 'unit test authorized audit',
      acknowledgeAuthorized: true,
      waitSeconds: 10,
    }, { signal: undefined })
    assert.equal(scanValue.status, 'succeeded')
    assert.equal(scanValue.counts.claimed, 1)
    assert.equal(scanValue.claimedTotal, 1)
    assert.equal(typeof scan.render, 'undefined')
    assert.match(scan.output.render({}, scanValue)[0].text, /GitHub/)

    const runTool = tools.get('sherlock_run')
    const runValue = await runTool.execute({ action: 'get', id: scanValue.runId, status: 'claimed' })
    assert.equal(runValue.ok, true)
    assert.equal(runValue.results.length, 1)
    assert.equal(runValue.results[0].site, 'GitHub')
    assert.equal(runValue.run.purpose, 'unit test authorized audit')

    const list = await runTool.execute({ action: 'list' })
    assert.equal(list.runs.length, 1)
    const sites = await runTool.execute({ action: 'sites', query: 'hub', limit: 10 })
    assert.ok(sites.sites.some((site) => site.name === 'GitHub'))
    const anyRows = await runTool.execute({ action: 'get', id: scanValue.runId, status: 'any' })
    assert.equal(anyRows.results.length, 3)
    assert.equal(anyRows.totalMatches, 3)

    const emailRoute = routes.get('/api/sherlock/suite/email')
    const emailResult = await jsonOf(await emailRoute.fetch(new Request('http://dsh.test/api/sherlock/suite/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: 'alice@example.com', includeGravatar: false, includeDns: false }),
    })))
    assert.equal(emailResult.status, 200)
    assert.equal(emailResult.body.ok, true)
    assert.equal(emailResult.body.result.provider, 'email')
    assert.equal(emailResult.body.result.target, 'a***@example.com')

    const pngPath = path.join(dir, 'pixel.png')
    await writeFile(pngPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
    const imageRoute = routes.get('/api/sherlock/suite/image')
    const imageResult = await jsonOf(await imageRoute.fetch(new Request('http://dsh.test/api/sherlock/suite/image', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: pngPath, ocr: false }),
    })))
    assert.equal(imageResult.status, 200)
    assert.equal(imageResult.body.ok, true)
    assert.equal(imageResult.body.result.provider, 'image')
    assert.equal(imageResult.body.result.meta.external_upload, false)

    const flightTool = tools.get('osint_flight')
    const flightValue = await flightTool.execute({
      observerLat: 0,
      observerLon: 0,
      observerElevationM: 0,
      aircraftAltitudeM: 1000,
      elevationAngleDeg: 45,
      bearingDeg: 90,
    })
    assert.equal(flightValue.provider, 'aviation')
    assert.equal(flightValue.meta.experimental, true)
    assert.match(flightTool.output.render({}, flightValue)[0].text, /experimental geometry spike/)

    const postRun = routes.get('/api/sherlock/runs')
    const badConsent = await jsonOf(await postRun.fetch(new Request('http://dsh.test/api/sherlock/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usernames: ['octocat'], sites: ['GitHub'], consent: { authorized: false, purpose: 'x' } }),
    })))
    assert.equal(badConsent.status, 400)
    assert.equal(badConsent.body.ok, false)
    assert.equal(badConsent.body.error.code, 'CONSENT_REQUIRED')

    const uiStarts = await jsonOf(await postRun.fetch(new Request('http://dsh.test/api/sherlock/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        usernames: ['octocat'],
        sites: ['GitHub'],
        timeoutSec: 15,
        consent: { authorized: true, purpose: 'ui test' },
      }),
    })))
    assert.equal(uiStarts.status, 201)
    assert.equal(uiStarts.body.ok, true)
    assert.equal(uiStarts.body.run.requestedBy, 'ui')
    const runId = uiStarts.body.run.id
    const finished = await runTool.execute({ action: 'get', id: runId, waitSeconds: 0 })
    assert.equal(finished.ok, true)
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})
