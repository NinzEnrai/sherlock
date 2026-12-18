/**
 * Agent tools for the fork's safe OSINT-suite providers.
 * They call the Python CLI with allow-listed arguments and return its JSON.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { isObject } from './validate.js'
import { runSuiteJson } from './suite.js'

const OUTPUT_SCHEMA = { type: 'object' }

function fail(message) {
  throw new Error(message)
}

function numberArg(value, name) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number)) fail(`${name} must be a number.`)
  return number
}

function intArg(value, name, fallback, min, max) {
  if (value === undefined || value === null) return fallback
  const number = numberArg(value, name)
  if (!Number.isInteger(number) || number < min || number > max) fail(`${name} must be an integer from ${min} to ${max}.`)
  return number
}

function renderFindings(payload) {
  const lines = [`${payload.provider} · ${payload.target}`, `findings: ${(payload.findings || []).length} · errors: ${(payload.errors || []).length}`]
  for (const finding of payload.findings || []) {
    lines.push(`- [${finding.confidence}] ${finding.source}: ${finding.claim}`)
    if (finding.url) lines.push(`  ${finding.url}`)
  }
  for (const error of payload.errors || []) lines.push(`! ${error.source}: ${error.message}`)
  const meta = payload.meta || {}
  if (meta.external_upload === false) lines.push('external upload: disabled (local-only)')
  if (meta.experimental === true) lines.push('experimental geometry spike; not live tracking')
  if (meta.manual_followups?.length) {
    lines.push('manual reverse-image follow-ups (no automatic upload):')
    for (const item of meta.manual_followups) lines.push(`- ${item.name}: ${item.url}`)
  }
  return [{ type: 'text', text: lines.join('\n') }]
}

export function registerSuiteTools(ctx, config) {
  const callSuite = (args, timeoutMs = config.suiteTimeoutMs) => runSuiteJson({
    python: config.suitePython,
    repo: config.suiteRepo,
    args,
    timeoutMs,
  })

  const emailTool = {
    name: 'osint_email',
    description:
      'Safe public-source email pivot: DNS, Gravatar hash lookup, and optional Have I Been Pwned breach names when the Host has HIBP_API_KEY. Never requests passwords, hashes, stealer logs, or login-bypass data. Returns a masked target by default.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        address: { type: 'string', description: 'Email address to investigate (public-source checks only).' },
        includeGravatar: { type: 'boolean', description: 'Check the Gravatar hash endpoint (default true).' },
        includeDns: { type: 'boolean', description: 'Resolve the email domain in DNS (default true).' },
        timeoutSec: { type: 'integer', description: 'Per-request timeout 1-60 seconds (default 10).' },
      },
      required: ['address'],
    },
    output: { schema: OUTPUT_SCHEMA, render: (_args, value) => renderFindings(value) },
    async execute(args) {
      if (!isObject(args) || typeof args.address !== 'string' || args.address.trim() === '') fail('address is required.')
      const timeoutSec = intArg(args.timeoutSec, 'timeoutSec', 10, 1, 60)
      const cli = ['email', args.address.trim(), '--json', '--timeout', String(timeoutSec)]
      if (args.includeGravatar === false) cli.push('--no-gravatar')
      if (args.includeDns === false) cli.push('--no-dns')
      return callSuite(cli, Math.min(config.suiteTimeoutMs, timeoutSec * 1000 + 5000))
    },
  }

  const imageTool = {
    name: 'osint_image',
    description:
      'Build a local-first image evidence pack: SHA-256, EXIF/GPS, OCR with Tesseract when available, and manual reverse-image-search links. Never uploads the image automatically; external_upload is always false.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', description: 'Absolute path to a local image file.' },
        ocr: { type: 'boolean', description: 'Run local Tesseract OCR (default true).' },
        timeoutSec: { type: 'integer', description: 'OCR timeout 1-300 seconds (default 30).' },
      },
      required: ['path'],
    },
    output: { schema: OUTPUT_SCHEMA, render: (_args, value) => renderFindings(value) },
    async execute(args) {
      if (!isObject(args) || typeof args.path !== 'string' || args.path.trim() === '') fail('path is required.')
      const file = args.path.trim()
      if (!path.isAbsolute(file)) fail('path must be an absolute path to a local image.')
      if (!existsSync(file)) fail('image file does not exist.')
      const timeoutSec = intArg(args.timeoutSec, 'timeoutSec', 30, 1, 300)
      const cli = ['image', file, '--json', '--timeout', String(timeoutSec)]
      if (args.ocr === false) cli.push('--no-ocr')
      return callSuite(cli, Math.min(config.suiteTimeoutMs, timeoutSec * 1000 + 10000))
    },
  }

  const flightTool = {
    name: 'osint_flight',
    description:
      'Experimental aircraft-overhead geometry spike (not a live tracker). Estimates a candidate ground point from observer lat/lon/elevation, aircraft altitude, bearing, and either elevation angle or slant distance. Output carries assumptions and low confidence.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        observerLat: { type: 'number', description: 'Observer latitude in degrees.' },
        observerLon: { type: 'number', description: 'Observer longitude in degrees.' },
        observerElevationM: { type: 'number', description: 'Observer elevation in metres MSL.' },
        aircraftAltitudeM: { type: 'number', description: 'Aircraft altitude in metres MSL.' },
        aircraftAltitudeFt: { type: 'number', description: 'Aircraft altitude in feet MSL (alternative to aircraftAltitudeM).' },
        bearingDeg: { type: 'number', description: 'Bearing from observer to aircraft, degrees clockwise from north.' },
        elevationAngleDeg: { type: 'number', description: 'Observed elevation angle above horizon in degrees.' },
        slantDistanceM: { type: 'number', description: 'Line-of-sight distance to aircraft in metres (alternative to elevationAngleDeg).' },
      },
      required: ['observerLat', 'observerLon', 'observerElevationM', 'bearingDeg'],
    },
    output: { schema: OUTPUT_SCHEMA, render: (_args, value) => renderFindings(value) },
    async execute(args) {
      if (!isObject(args)) fail('Tool arguments must be an object.')
      const lat = numberArg(args.observerLat, 'observerLat')
      const lon = numberArg(args.observerLon, 'observerLon')
      const elev = numberArg(args.observerElevationM, 'observerElevationM')
      const bearing = numberArg(args.bearingDeg, 'bearingDeg')
      const hasM = args.aircraftAltitudeM !== undefined && args.aircraftAltitudeM !== null
      const hasFt = args.aircraftAltitudeFt !== undefined && args.aircraftAltitudeFt !== null
      if (hasM === hasFt) fail('Supply exactly one of aircraftAltitudeM or aircraftAltitudeFt.')
      const hasAngle = args.elevationAngleDeg !== undefined && args.elevationAngleDeg !== null
      const hasSlant = args.slantDistanceM !== undefined && args.slantDistanceM !== null
      if (hasAngle === hasSlant) fail('Supply exactly one of elevationAngleDeg or slantDistanceM.')
      const cli = ['flight', '--observer', `${lat},${lon},${elev}`, '--bearing', String(bearing), '--json']
      if (hasM) cli.push('--altitude-m', String(numberArg(args.aircraftAltitudeM, 'aircraftAltitudeM')))
      else cli.push('--altitude-ft', String(numberArg(args.aircraftAltitudeFt, 'aircraftAltitudeFt')))
      if (hasAngle) cli.push('--elevation-angle', String(numberArg(args.elevationAngleDeg, 'elevationAngleDeg')))
      else cli.push('--slant-distance-m', String(numberArg(args.slantDistanceM, 'slantDistanceM')))
      return callSuite(cli, Math.min(config.suiteTimeoutMs, 30000))
    },
  }

  ctx.effect(() => ctx.tools.register(emailTool), 'sherlock: tool osint_email')
  ctx.effect(() => ctx.tools.register(imageTool), 'sherlock: tool osint_image')
  ctx.effect(() => ctx.tools.register(flightTool), 'sherlock: tool osint_flight')
}
