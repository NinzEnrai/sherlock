/**
 * Sherlock engine wrapper: spawn without a shell, capture output, parse CSV.
 */
import { execFile, spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { SherlockError } from './validate.js'

const execFileAsync = promisify(execFile)

export const ENGINE_TIMEOUT_MS = 15_000

/**
 * Run `sherlock --version` and return parsed version information.
 * Never throws; a failure is reported in the object.
 */
export async function checkEngine(engineBin, expectedVersion) {
  try {
    const { stdout, stderr } = await execFileAsync(engineBin, ['--version'], {
      timeout: ENGINE_TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
    })
    const text = `${stdout}\n${stderr}`
    const match = /Sherlock\s+v?([0-9]+(?:\.[0-9]+)*)/i.exec(text)
    const version = match ? match[1] : null
    if (version === null) {
      return { ok: false, version: null, expectedVersion, message: 'Sherlock --version returned an unexpected format.' }
    }
    if (expectedVersion && version !== expectedVersion) {
      return {
        ok: false,
        version,
        expectedVersion,
        message: `Engine version ${version} does not match the pinned site pack version ${expectedVersion}.`,
      }
    }
    return { ok: true, version, expectedVersion, message: '' }
  } catch (error) {
    return {
      ok: false,
      version: null,
      expectedVersion,
      message: error?.code === 'ENOENT'
        ? `Sherlock engine not found at ${engineBin}.`
        : `Sherlock --version failed: ${error?.message ?? String(error)}`,
    }
  }
}

/**
 * Build the fixed, allow-listed argv for one Sherlock run.
 */
export function buildSherlockArgs({ packPath, usernames, sites, includeNsfw, timeoutSec, proxy, rawDir }) {
  const args = [
    '--json', packPath,
    '--ignore-exclusions',
    '--print-all',
    '--csv',
    '--output-json',
    '--no-color',
    '--folderoutput', rawDir,
    '--timeout', String(timeoutSec),
  ]
  if (includeNsfw) args.push('--nsfw')
  if (proxy) args.push('--proxy', proxy)
  if (Array.isArray(sites)) {
    for (const site of sites) args.push('--site', site)
  }
  args.push(...usernames)
  return args
}

/**
 * Spawn one engine process and wait for it to exit.
 * Returns captured output, exit status, and whether cancellation or timeout won.
 */
export function runEngineProcess({ engineBin, args, cwd, timeoutMs, signal }) {
  return new Promise((resolve) => {
    let child
    let settled = false
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let aborted = false
    let timeoutTimer = null
    let killTimer = null

    const finish = (value) => {
      if (settled) return
      settled = true
      if (timeoutTimer) clearTimeout(timeoutTimer)
      if (killTimer) clearTimeout(killTimer)
      if (signal) signal.removeEventListener('abort', onAbort)
      resolve(value)
    }

    const killChild = () => {
      try {
        child?.kill('SIGTERM')
      } catch {
        /* already gone */
      }
      killTimer = setTimeout(() => {
        try {
          child?.kill('SIGKILL')
        } catch {
          /* already gone */
        }
      }, 2500)
      killTimer.unref?.()
    }

    const onAbort = () => {
      aborted = true
      killChild()
    }

    if (signal?.aborted) {
      resolve({ code: null, signal: null, stdout: '', stderr: '', aborted: true, timedOut: false, error: '' })
      return
    }

    try {
      child = spawn(engineBin, args, {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
      })
    } catch (error) {
      resolve({ code: null, signal: null, stdout: '', stderr: '', aborted: false, timedOut: false, error: error.message })
      return
    }

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })

    child.on('error', (error) => {
      finish({ code: null, signal: null, stdout, stderr, aborted, timedOut, error: error.message })
    })
    child.on('close', (code, exitSignal) => {
      finish({ code, signal: exitSignal, stdout, stderr, aborted, timedOut, error: '' })
    })

    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    timeoutTimer = setTimeout(() => {
      timedOut = true
      killChild()
    }, timeoutMs)
  })
}

/** RFC-4180-style CSV parser (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(field)
      field = ''
      if (row.some((value) => value !== '') || row.length > 1) rows.push(row)
      row = []
    } else {
      field += char
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    if (row.some((value) => value !== '') || row.length > 1) rows.push(row)
  }
  return rows
}

const STATUS_ALIASES = {
  claimed: 'claimed',
  available: 'available',
  unknown: 'unknown',
  waf: 'waf',
  illegal: 'illegal',
}

export function normalizeStatus(value) {
  const key = String(value ?? '').trim().toLowerCase()
  return STATUS_ALIASES[key] ?? 'unknown'
}

/**
 * Parse one Sherlock CSV report. The CSV header is:
 * username,name,url_main,url_user,exists,http_status,response_time_s
 * The `exists` column actually holds the status string (Claimed/Available/...).
 */
export function parseSherlockCsv(text) {
  const table = parseCsv(text)
  if (table.length === 0) throw new SherlockError('ENGINE_OUTPUT', 'Sherlock produced an empty CSV file.', 502)
  const header = table[0].map((value) => value.trim().toLowerCase())
  const required = ['username', 'name', 'url_main', 'url_user', 'exists', 'http_status', 'response_time_s']
  const indices = {}
  for (const name of required) {
    const index = header.indexOf(name)
    if (index === -1) {
      throw new SherlockError('ENGINE_OUTPUT', `Sherlock CSV is missing column "${name}".`, 502)
    }
    indices[name] = index
  }
  const results = []
  for (const row of table.slice(1)) {
    if (row.length === 0 || row.every((cell) => cell === '')) continue
    const httpRaw = row[indices.http_status]
    const httpNumber = Number(httpRaw)
    const timeRaw = row[indices.response_time_s]
    const timeNumber = Number(timeRaw)
    results.push({
      username: row[indices.username],
      site: row[indices.name],
      status: normalizeStatus(row[indices.exists]),
      url: row[indices.url_user],
      urlMain: row[indices.url_main],
      httpStatus: httpRaw === '' || !Number.isFinite(httpNumber) ? null : httpNumber,
      responseTimeSec: timeRaw === '' || !Number.isFinite(timeNumber) ? null : timeNumber,
    })
  }
  return results
}

/**
 * Parse the fork's structured JSON report (`--output-json`). Falls back to CSV
 * in readRawResults when an older engine (or a test fixture) has no JSON file.
 */
export function parseSherlockJson(text) {
  let report
  try {
    report = JSON.parse(text)
  } catch (error) {
    throw new SherlockError('ENGINE_OUTPUT', `Sherlock JSON is invalid: ${error.message}`, 502)
  }
  if (report === null || typeof report !== 'object' || !Array.isArray(report.results)) {
    throw new SherlockError('ENGINE_OUTPUT', 'Sherlock JSON is missing results.', 502)
  }
  return report.results.map((row) => {
    const httpNumber = Number(row.http_status)
    const timeNumber = Number(row.response_time_s)
    return {
      username: row.username,
      site: row.site,
      status: normalizeStatus(row.status),
      url: row.url,
      urlMain: row.url_main,
      httpStatus: row.http_status === null || row.http_status === '' || !Number.isFinite(httpNumber) ? null : httpNumber,
      responseTimeSec: row.response_time_s === null || row.response_time_s === '' || !Number.isFinite(timeNumber) ? null : timeNumber,
    }
  })
}

/** Read and parse `<rawDir>/<username>.csv` for each validated username. */
export async function readRawResults(rawDir, usernames) {
  const results = []
  for (const username of usernames) {
    const jsonFile = path.join(rawDir, `${username}.json`)
    const file = path.join(rawDir, `${username}.csv`)
    try {
      const jsonText = await readFile(jsonFile, 'utf8')
      results.push(...parseSherlockJson(jsonText))
      continue
    } catch (error) {
      if (error instanceof SherlockError) throw error
      /* no JSON report: use the CSV path below (older engine/fixture) */
    }
    let text
    try {
      text = await readFile(file, 'utf8')
    } catch {
      throw new SherlockError('ENGINE_OUTPUT', `Sherlock did not produce a CSV file for "${username}".`, 502)
    }
    results.push(...parseSherlockCsv(text))
  }
  return results
}

export function emptyCounts() {
  return { claimed: 0, available: 0, unknown: 0, waf: 0, illegal: 0 }
}

export function countStatuses(results) {
  const counts = emptyCounts()
  for (const row of results) {
    if (Object.prototype.hasOwnProperty.call(counts, row.status)) counts[row.status] += 1
    else counts.unknown += 1
  }
  return counts
}
