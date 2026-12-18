import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { buildSherlockArgs, countStatuses, normalizeStatus, parseCsv, parseSherlockCsv, parseSherlockJson } from '../lib/engine.js'
import { loadSitePack } from '../lib/site-pack.js'
import { validateRunId, validateRunRequest } from '../lib/validate.js'
import { normalizeConfig } from '../lib/config.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packPath = path.join(root, 'data', 'site-pack.json')
const metaPath = path.join(root, 'data', 'site-pack.meta.json')
const config = normalizeConfig({ engineBin: '/bin/true', sitePack: packPath, runsDir: '/tmp/sherlock-unused' })
const pack = loadSitePack(packPath, metaPath)

test('site pack loads, verifies its hash, and keeps the pinned counts', () => {
  assert.ok(pack.siteCount > 400)
  assert.ok(pack.nsfwCount > 0)
  assert.ok(pack.entries.has('GitHub'))
  assert.equal(pack.sha256, pack.meta.sha256)
})

test('CSV parser handles quotes, commas, and CRLF', () => {
  const rows = parseCsv('a,b,c\r\n1,"two, and a ""quote""",3\r\n')
  assert.deepEqual(rows, [['a', 'b', 'c'], ['1', 'two, and a "quote"', '3']])
})

test('Sherlock CSV parser reads status from the exists column', () => {
  const rows = parseSherlockCsv([
    'username,name,url_main,url_user,exists,http_status,response_time_s',
    'octocat,GitHub,https://github.com/,https://github.com/octocat,Claimed,200,0.31',
    'octocat,GitLab,https://gitlab.com/,https://gitlab.com/octocat,Available,404,',
    'octocat,Example,https://example.com/,https://example.com/octocat,Unknown,,',
  ].join('\n'))
  assert.equal(rows.length, 3)
  assert.equal(rows[0].status, 'claimed')
  assert.equal(rows[0].httpStatus, 200)
  assert.equal(rows[0].responseTimeSec, 0.31)
  assert.equal(rows[1].httpStatus, 404)
  assert.equal(rows[1].responseTimeSec, null)
  assert.equal(rows[2].status, 'unknown')
  assert.equal(rows[2].httpStatus, null)
  assert.deepEqual(countStatuses(rows), { claimed: 1, available: 1, unknown: 1, waf: 0, illegal: 0 })
})

test('Sherlock CSV parser rejects a missing required column', () => {
  assert.throws(() => parseSherlockCsv('username,name\nfoo,bar\n'), /missing column/)
})

test('status aliases normalize case and unknown values collapse to unknown', () => {
  assert.equal(normalizeStatus('Claimed'), 'claimed')
  assert.equal(normalizeStatus('waf'), 'waf')
  assert.equal(normalizeStatus('something-new'), 'unknown')
})

test('argv builder uses allow-listed flags and exact site names', () => {
  const args = buildSherlockArgs({
    packPath: '/data/site-pack.json',
    usernames: ['octocat'],
    sites: ['GitHub'],
    includeNsfw: false,
    timeoutSec: 15,
    proxy: null,
    rawDir: '/runs/id/raw',
  })
  assert.deepEqual(args, [
    '--json', '/data/site-pack.json',
    '--ignore-exclusions', '--print-all', '--csv', '--output-json', '--no-color',
    '--folderoutput', '/runs/id/raw', '--timeout', '15',
    '--site', 'GitHub', 'octocat',
  ])
})

test('fork JSON report parser normalizes rows like the CSV parser', () => {
  const rows = parseSherlockJson(JSON.stringify({
    username: 'octocat',
    site_count: 2,
    counts: { claimed: 1, available: 1 },
    results: [
      { username: 'octocat', site: 'GitHub', url_main: 'https://github.com/', url: 'https://github.com/octocat', status: 'Claimed', http_status: 200, response_time_s: 0.12, context: null },
      { username: 'octocat', site: 'GitLab', url_main: 'https://gitlab.com/', url: 'https://gitlab.com/octocat', status: 'Available', http_status: 404, response_time_s: null, context: null },
    ],
  }))
  assert.equal(rows.length, 2)
  assert.equal(rows[0].status, 'claimed')
  assert.equal(rows[0].httpStatus, 200)
  assert.equal(rows[0].responseTimeSec, 0.12)
  assert.equal(rows[1].status, 'available')
  assert.equal(rows[1].responseTimeSec, null)
  assert.equal(rows[1].urlMain, 'https://gitlab.com/')
})

test('username validation blocks traversal, option injection, and missing consent', () => {
  const base = { consent: { authorized: true, purpose: 'authorized audit' }, timeoutSec: 15, sites: ['GitHub'] }
  assert.deepEqual(validateRunRequest({ ...base, usernames: ['octocat'] }, config, pack).usernames, ['octocat'])
  for (const bad of ['../../etc/passwd', '--json', 'a b', '', 'a/b', '.hidden']) {
    assert.throws(() => validateRunRequest({ ...base, usernames: [bad] }, config, pack), /Invalid username|At least one username/)
  }
  assert.throws(() => validateRunRequest({ ...base, usernames: ['octocat'], consent: { authorized: false, purpose: 'x' } }, config, pack), /Confirm/)
  assert.throws(() => validateRunRequest({ ...base, usernames: ['octocat'], sites: ['Not A Site'] }, config, pack), /Unknown site/)
  assert.throws(() => validateRunRequest({ ...base, usernames: ['octocat'], includeNsfw: true }, config, pack), /NSFW sites are disabled/)
  assert.throws(() => validateRunRequest({ ...base, usernames: ['a', 'b', 'c', 'd', 'e', 'f'] }, config, pack), /At most/)
  assert.throws(() => validateRunId('../../etc/passwd'), /not valid/)
})
