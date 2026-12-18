/**
 * Load and validate the pinned Sherlock site pack.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { SherlockError } from './validate.js'

export function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * Read site-pack.json plus its sidecar meta file.
 * Throws SherlockError on any structural or integrity problem.
 */
export function loadSitePack(packPath, metaPath) {
  let packBuffer
  let meta
  try {
    packBuffer = readFileSync(packPath)
    meta = JSON.parse(readFileSync(metaPath, 'utf8'))
  } catch (error) {
    throw new SherlockError('SITE_PACK_UNAVAILABLE', `Could not read site pack or metadata: ${error.message}`, 503)
  }

  const actualSha = sha256Buffer(packBuffer)
  if (typeof meta !== 'object' || meta === null) {
    throw new SherlockError('SITE_PACK_INVALID', 'Site pack metadata is not an object.', 503)
  }
  if (meta.sha256 !== actualSha) {
    throw new SherlockError('SITE_PACK_HASH', 'Site pack hash does not match site-pack.meta.json.', 503)
  }
  if (typeof meta.engineVersion !== 'string' || meta.engineVersion === '') {
    throw new SherlockError('SITE_PACK_INVALID', 'Site pack metadata is missing engineVersion.', 503)
  }

  let parsed
  try {
    parsed = JSON.parse(packBuffer.toString('utf8'))
  } catch (error) {
    throw new SherlockError('SITE_PACK_INVALID', `Site pack is not valid JSON: ${error.message}`, 503)
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SherlockError('SITE_PACK_INVALID', 'Site pack must be a JSON object.', 503)
  }

  const entries = new Map()
  const nsfwNames = new Set()
  for (const [name, value] of Object.entries(parsed)) {
    if (name === '$schema') continue
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new SherlockError('SITE_PACK_INVALID', `Site "${name}" is not an object.`, 503)
    }
    if (typeof value.url !== 'string' || typeof value.urlMain !== 'string') {
      throw new SherlockError('SITE_PACK_INVALID', `Site "${name}" is missing url/urlMain.`, 503)
    }
    const nsfw = value.isNSFW === true
    if (nsfw) nsfwNames.add(name)
    entries.set(name, {
      name,
      urlMain: value.urlMain,
      url: value.url,
      nsfw,
      errorType: Array.isArray(value.errorType) ? value.errorType.join('+') : String(value.errorType ?? ''),
    })
  }
  if (entries.size === 0) {
    throw new SherlockError('SITE_PACK_INVALID', 'Site pack contains no sites.', 503)
  }

  return {
    packPath,
    meta,
    sha256: actualSha,
    entries,
    names: [...entries.keys()].sort((a, b) => a.localeCompare(b)),
    nsfwNames,
    siteCount: entries.size,
    nsfwCount: nsfwNames.size,
  }
}

/** Public site list for the sidebar picker. */
export function publicSites(pack) {
  return pack.names.map((name) => {
    const site = pack.entries.get(name)
    return { name, urlMain: site.urlMain, nsfw: site.nsfw, errorType: site.errorType }
  })
}

/** Counts of sites that are allowed under an NSFW setting. */
export function allowedSiteCount(pack, includeNsfw) {
  return includeNsfw ? pack.siteCount : pack.siteCount - pack.nsfwCount
}
