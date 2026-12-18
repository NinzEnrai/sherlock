#!/usr/bin/env node
// Deterministic fake engine for offline tests. It mimics the public CLI
// surface used by the Host: --version, --json, --folderoutput, --site,
// --timeout, --proxy, --nsfw, and positional usernames.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('Sherlock v0.16.2')
  process.exit(0)
}

const mode = process.env.FAKE_MODE || 'normal'
if (mode === 'fail') {
  console.error('simulated engine failure')
  process.exit(2)
}
if (mode === 'hang') {
  process.on('SIGTERM', () => process.exit(143))
  setInterval(() => {}, 10_000)
} else {
  let folder = null
  let index = 0
  while (index < args.length) {
    const arg = args[index]
    if (arg === '--folderoutput') {
      folder = args[index + 1]
      index += 2
    } else if (arg === '--json' || arg === '--timeout' || arg === '--proxy' || arg === '--site') {
      index += 2
    } else if (arg.startsWith('--')) {
      index += 1
    } else {
      break
    }
  }
  const usernames = args.slice(index)
  if (!folder || usernames.length === 0) {
    console.error('fake-sherlock: missing --folderoutput or usernames')
    process.exit(2)
  }
  console.log(`[*] Checking username ${usernames.join(', ')} on:`)
  const delay = Number(process.env.FAKE_DELAY_MS || 0)
  setTimeout(() => {
    mkdirSync(folder, { recursive: true })
    for (const username of usernames) {
      const lines = [
        'username,name,url_main,url_user,exists,http_status,response_time_s',
        [username, 'GitHub', 'https://github.com/', `https://github.com/${username}`, 'Claimed', '200', '0.12'].join(','),
        [username, 'GitLab', 'https://gitlab.com/', `https://gitlab.com/${username}`, 'Available', '404', '0.22'].join(','),
        [username, 'Example', 'https://example.com/', `https://example.com/${username}`, 'Unknown', '', ''].join(','),
      ]
      writeFileSync(path.join(folder, `${username}.csv`), `${lines.join('\n')}\n`)
    }
    process.exit(0)
  }, delay)
}
