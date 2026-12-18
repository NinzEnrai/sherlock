/**
 * Validation and small shared helpers for the Sherlock Host half.
 * All model-controlled or browser-controlled values pass through here before
 * they can reach argv or the filesystem.
 */

export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MIN_TIMEOUT_SEC = 5
const MAX_TIMEOUT_SEC = 120
const MAX_SITES = 500

/** Error carrying an HTTP-style status and stable code. */
export class SherlockError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'SherlockError'
    this.code = code
    this.status = status
  }
}

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function asInteger(value, name, { min, max, fallback } = {}) {
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback
    throw new SherlockError('INVALID_INPUT', `${name} is required.`)
  }
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isInteger(number)) {
    throw new SherlockError('INVALID_INPUT', `${name} must be an integer.`)
  }
  if ((min !== undefined && number < min) || (max !== undefined && number > max)) {
    throw new SherlockError('INVALID_INPUT', `${name} must be between ${min} and ${max}.`)
  }
  return number
}

export function parseLimit(value, fallback = 20, max = 50) {
  if (value === undefined || value === null || value === '') return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) {
    throw new SherlockError('INVALID_INPUT', 'limit must be a positive integer.')
  }
  return Math.min(number, max)
}

export function validateRunId(value) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new SherlockError('INVALID_RUN_ID', 'Run id is not valid.')
  }
  return value
}

/**
 * Validate and normalize a run request against the loaded site pack.
 * @param body - parsed JSON body from the UI route or agent tool.
 * @param config - normalized Host config.
 * @param pack - loaded site pack from site-pack.js.
 */
export function validateRunRequest(body, config, pack) {
  if (!isObject(body)) {
    throw new SherlockError('INVALID_INPUT', 'Request body must be a JSON object.')
  }

  if (!Array.isArray(body.usernames)) {
    throw new SherlockError('INVALID_INPUT', 'usernames must be an array.')
  }
  const usernames = []
  for (const raw of body.usernames) {
    if (typeof raw !== 'string') {
      throw new SherlockError('INVALID_INPUT', 'Every username must be a string.')
    }
    const value = raw.trim()
    if (!USERNAME_RE.test(value)) {
      throw new SherlockError(
        'INVALID_USERNAME',
        `Invalid username "${value.slice(0, 80)}". Use 1-64 letters, digits, dots, underscores, or hyphens starting with a letter or digit.`,
      )
    }
    if (!usernames.includes(value)) usernames.push(value)
  }
  if (usernames.length === 0) {
    throw new SherlockError('INVALID_INPUT', 'At least one username is required.')
  }
  if (usernames.length > config.maxUsernames) {
    throw new SherlockError('INVALID_INPUT', `At most ${config.maxUsernames} usernames are allowed per run.`)
  }

  const includeNsfw = body.includeNsfw === true
  if (includeNsfw && !config.allowNsfw) {
    throw new SherlockError('NSFW_DISABLED', 'NSFW sites are disabled by the Host configuration.', 403)
  }

  let sites = null
  if (body.sites !== undefined && body.sites !== null) {
    if (!Array.isArray(body.sites)) {
      throw new SherlockError('INVALID_INPUT', 'sites must be null or an array of site names.')
    }
    const selected = []
    for (const raw of body.sites) {
      if (typeof raw !== 'string' || raw.trim() === '') {
        throw new SherlockError('INVALID_INPUT', 'Every site must be a non-empty string.')
      }
      const name = raw.trim()
      if (!pack.entries.has(name)) {
        throw new SherlockError('UNKNOWN_SITE', `Unknown site "${name.slice(0, 80)}".`)
      }
      const site = pack.entries.get(name)
      if (site.nsfw && !includeNsfw) {
        throw new SherlockError('NSFW_DISABLED', `Site "${name.slice(0, 80)}" is NSFW; enable NSFW or remove it from the selection.`, 403)
      }
      if (!selected.includes(name)) selected.push(name)
    }
    if (selected.length === 0) {
      throw new SherlockError('INVALID_INPUT', 'Select at least one site, or omit sites to check all sites.')
    }
    if (selected.length > MAX_SITES) {
      throw new SherlockError('INVALID_INPUT', `At most ${MAX_SITES} sites can be selected.`)
    }
    sites = selected
  }

  const timeoutSec = asInteger(body.timeoutSec, 'timeoutSec', {
    min: MIN_TIMEOUT_SEC,
    max: MAX_TIMEOUT_SEC,
    fallback: config.defaultTimeoutSec,
  })

  const consent = body.consent
  if (!isObject(consent) || consent.authorized !== true) {
    throw new SherlockError('CONSENT_REQUIRED', 'Confirm that you have a legitimate purpose or authorization for this lookup.')
  }
  if (typeof consent.purpose !== 'string') {
    throw new SherlockError('INVALID_INPUT', 'A short purpose is required.')
  }
  const purpose = consent.purpose.trim()
  if (purpose.length < 3 || purpose.length > 200) {
    throw new SherlockError('INVALID_INPUT', 'Purpose must be 3-200 characters.')
  }

  return { usernames, sites, includeNsfw, timeoutSec, consent: { authorized: true, purpose } }
}
