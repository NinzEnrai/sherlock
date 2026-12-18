/**
 * Adapter that runs the forked Sherlock OSINT-suite CLI as a child process.
 * The Python package is invoked with a fixed module entry point and argv
 * arrays only (no shell), and must print one JSON object on stdout.
 */
import { execFile } from 'node:child_process'

export function runSuiteJson({ python, repo, args, timeoutMs = 120000, extraEnv = {} }) {
  return new Promise((resolve, reject) => {
    execFile(python, ['-m', 'osint_suite', ...args], {
      cwd: repo,
      env: {
        ...process.env,
        PYTHONPATH: repo,
        PYTHONIOENCODING: 'utf-8',
        ...extraEnv,
      },
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
      shell: false,
    }, (error, stdout, stderr) => {
      if (error) {
        const detail = (stderr || error.message || '').trim()
        reject(new Error(`osint_suite ${args[0] ?? ''} failed${error.killed ? ' (timeout)' : ''}: ${detail.slice(0, 1200)}`))
        return
      }
      try {
        const payload = JSON.parse(stdout)
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
          reject(new Error('osint_suite returned a non-object JSON value.'))
          return
        }
        resolve(payload)
      } catch (parseError) {
        reject(new Error(`osint_suite returned invalid JSON: ${parseError.message}`))
      }
    })
  })
}
