/**
 * Config normalization and validation. Values usually come from the bundle
 * patch; unknown keys are rejected so typos do not silently disable limits.
 */
import { fileURLToPath } from 'node:url'
import { SherlockError, isObject } from './validate.js'

const BUNDLE_PACK = fileURLToPath(new URL('../data/site-pack.json', import.meta.url))

export const DEFAULT_CONFIG = Object.freeze({
  engineBin: '/root/OSINT/sherlock-engine/venv/bin/sherlock',
  suitePython: '/root/OSINT/sherlock-engine/venv/bin/python',
  suiteRepo: '/root/OSINT/sherlock',
  suiteTimeoutMs: 120000,
  sitePack: BUNDLE_PACK,
  sitePackMeta: null,
  runsDir: '/root/OSINT/sherlock-runs',
  proxy: null,
  defaultTimeoutSec: 15,
  maxRunSeconds: 600,
  maxUsernames: 5,
  maxConcurrentRuns: 1,
  allowNsfw: false,
})

const KNOWN_KEYS = new Set(Object.keys(DEFAULT_CONFIG))

function requireString(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new SherlockError('CONFIG_INVALID', `${name} must be a non-empty string.`, 500)
  }
  return value
}

function requireInt(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new SherlockError('CONFIG_INVALID', `${name} must be an integer between ${min} and ${max}.`, 500)
  }
  return value
}

/**
 * Normalize and validate the plugin config.
 */
export function normalizeConfig(raw) {
  if (raw !== undefined && raw !== null && !isObject(raw)) {
    throw new SherlockError('CONFIG_INVALID', 'Plugin config must be an object.', 500)
  }
  const merged = { ...DEFAULT_CONFIG, ...(raw ?? {}) }
  for (const key of Object.keys(raw ?? {})) {
    if (!KNOWN_KEYS.has(key)) {
      throw new SherlockError('CONFIG_INVALID', `Unknown Sherlock config key "${key}".`, 500)
    }
  }
  const engineBin = requireString(merged.engineBin, 'engineBin')
  const suitePython = requireString(merged.suitePython, 'suitePython')
  const suiteRepo = requireString(merged.suiteRepo, 'suiteRepo')
  const sitePack = requireString(merged.sitePack, 'sitePack')
  const runsDir = requireString(merged.runsDir, 'runsDir')
  const sitePackMeta = merged.sitePackMeta === null || merged.sitePackMeta === undefined
    ? sitePack.replace(/\.json$/i, '.meta.json')
    : requireString(merged.sitePackMeta, 'sitePackMeta')

  let proxy = merged.proxy
  if (proxy === '' || proxy === undefined) proxy = null
  if (proxy !== null) {
    if (typeof proxy !== 'string') {
      throw new SherlockError('CONFIG_INVALID', 'proxy must be null or a URL string.', 500)
    }
    let parsed
    try {
      parsed = new URL(proxy)
    } catch {
      throw new SherlockError('CONFIG_INVALID', 'proxy is not a valid URL.', 500)
    }
    if (!['http:', 'https:', 'socks5:', 'socks5h:'].includes(parsed.protocol)) {
      throw new SherlockError('CONFIG_INVALID', 'proxy must use http, https, socks5, or socks5h.', 500)
    }
  }

  const allowNsfw = merged.allowNsfw === true
  if (typeof merged.allowNsfw !== 'boolean') {
    throw new SherlockError('CONFIG_INVALID', 'allowNsfw must be a boolean.', 500)
  }

  return {
    engineBin,
    suitePython,
    suiteRepo,
    suiteTimeoutMs: requireInt(merged.suiteTimeoutMs, 'suiteTimeoutMs', 5000, 600000),
    sitePack,
    sitePackMeta,
    runsDir,
    proxy,
    defaultTimeoutSec: requireInt(merged.defaultTimeoutSec, 'defaultTimeoutSec', 5, 120),
    maxRunSeconds: requireInt(merged.maxRunSeconds, 'maxRunSeconds', 30, 1800),
    maxUsernames: requireInt(merged.maxUsernames, 'maxUsernames', 1, 20),
    maxConcurrentRuns: requireInt(merged.maxConcurrentRuns, 'maxConcurrentRuns', 1, 3),
    allowNsfw,
  }
}
