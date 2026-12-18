/**
 * File-backed run store. Every run has its own directory under runsDir.
 */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { UUID_RE } from './validate.js'

async function writeJsonAtomic(file, value) {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temp, file)
}

export class RunStore {
  constructor(runsDir) {
    this.runsDir = runsDir
  }

  runDir(id) {
    if (!UUID_RE.test(id)) throw new Error('Invalid run id')
    return path.join(this.runsDir, id)
  }

  rawDir(id) { return path.join(this.runDir(id), 'raw') }
  logsDir(id) { return path.join(this.runDir(id), 'logs') }
  metaFile(id) { return path.join(this.runDir(id), 'meta.json') }
  resultFile(id) { return path.join(this.runDir(id), 'result.json') }

  async createRun(meta) {
    const dir = this.runDir(meta.id)
    await mkdir(path.join(dir, 'raw'), { recursive: true })
    await mkdir(path.join(dir, 'logs'), { recursive: true })
    await writeJsonAtomic(this.metaFile(meta.id), meta)
    return dir
  }

  async writeMeta(meta) {
    await writeJsonAtomic(this.metaFile(meta.id), meta)
  }

  async readMeta(id) {
    return JSON.parse(await readFile(this.metaFile(id), 'utf8'))
  }

  async writeResult(id, result) {
    await writeJsonAtomic(this.resultFile(id), result)
  }

  async readResult(id) {
    try {
      return JSON.parse(await readFile(this.resultFile(id), 'utf8'))
    } catch {
      return null
    }
  }

  async writeLog(id, name, text) {
    await writeFile(path.join(this.logsDir(id), name), text ?? '', 'utf8')
  }

  async listRuns(limit = 50) {
    let entries = []
    try {
      entries = await readdir(this.runsDir, { withFileTypes: true })
    } catch {
      return []
    }
    const metas = await Promise.all(entries
      .filter((entry) => entry.isDirectory() && UUID_RE.test(entry.name))
      .map(async (entry) => {
        try {
          return await this.readMeta(entry.name)
        } catch {
          return null
        }
      }))
    return metas
      .filter((meta) => meta !== null)
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .slice(0, limit)
      .map((meta) => summaryOf(meta))
  }

  async getRun(id) {
    const meta = await this.readMeta(id)
    const result = await this.readResult(id)
    return { ...meta, results: Array.isArray(result?.results) ? result.results : [] }
  }
}

export function summaryOf(meta) {
  return {
    id: meta.id,
    status: meta.status,
    usernames: meta.usernames ?? [],
    counts: meta.counts ?? { claimed: 0, available: 0, unknown: 0, waf: 0, illegal: 0 },
    createdAt: meta.createdAt ?? '',
    finishedAt: meta.finishedAt ?? null,
    requestedBy: meta.requestedBy ?? 'ui',
    purpose: meta.purpose ?? meta.consent?.purpose ?? '',
    error: meta.error ?? null,
  }
}
