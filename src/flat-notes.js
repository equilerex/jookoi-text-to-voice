// The effect that turns an acted voice into a machine. The work is in flat-notes.py, uv fetches what it needs on first use.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readWav, writeWav } from './audio.js'
import { track } from './children.js'
import { root } from './paths.js'

const script = join(root, 'src', 'flat-notes.py')
const LONGEST_WAIT = 5 * 60_000 // the first use downloads the packages, later ones take seconds

export async function flattenNotes(audio) {
  const folder = mkdtempSync(join(tmpdir(), 'flat-notes-'))
  const [before, after] = [join(folder, 'before.wav'), join(folder, 'after.wav')]
  try {
    writeWav(before, audio)
    await new Promise((done, fail) => {
      const uv = track(spawn('uv', ['run', '--quiet', '--script', script, before, after], { windowsHide: true, timeout: LONGEST_WAIT }))
      let output = ''
      uv.stderr.setEncoding('utf8').on('data', (text) => { output += text })
      uv.stdout.resume()
      uv.on('error', (error) => fail(new Error(error.code === 'ENOENT' ? 'The flat-notes effect needs uv. Install it with: winget install astral-sh.uv' : error.message)))
      uv.on('close', (code) => code === 0 ? done() : fail(new Error(`The flat-notes effect failed: ${output.trim().slice(-300) || 'it was stopped'}`)))
    })
    return readWav(after)
  } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
}
