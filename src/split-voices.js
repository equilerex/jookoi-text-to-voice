// Splits a clip into one wav per speaker. The work is in split-voices.py. uv fetches the packages on first use.
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { track } from './children.js'
import { root } from './paths.js'

const script = resolve(root, 'src', 'split-voices.py')

export function splitVoices(source, out) {
  if (!source) return Promise.reject(new Error('Usage: npm run split <file-or-folder> [out-folder]'))
  const args = ['run', '--script', script, resolve(source)]
  if (out) args.push(resolve(out))
  return new Promise((done, fail) => {
    const uv = track(spawn('uv', args, { windowsHide: true }))
    let errors = ''
    uv.stdout.on('data', (chunk) => process.stdout.write(chunk))
    uv.stderr.setEncoding('utf8').on('data', (text) => { errors += text; process.stderr.write(text) })
    uv.on('error', (error) => fail(new Error(error.code === 'ENOENT' ? 'Splitting voices needs uv. Install it with: winget install astral-sh.uv' : error.message)))
    uv.on('close', (code) => code === 0 ? done() : fail(new Error(errors.trim().slice(-300) || 'It was stopped')))
  })
}
