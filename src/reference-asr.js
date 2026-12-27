import { readWav, speechLevel, peakLevel } from './audio.js'
import { Stopped } from './children.js'
import { appendFileSync } from 'node:fs'
import { errorLog } from './paths.js'

export function transcripts(output) {
  const texts = new Map()
  let id
  for (const line of output.split(/\r?\n/)) {
    if (line.startsWith('request_id=')) id = line.slice(11).trim()
    if (line.startsWith('text_output=') && id) texts.set(id, line.slice(12).trim())
  }
  return texts
}

// Keep the recognizer's response status. An empty take can be retried, but an
// empty reference stops every script using it. Never put speech in diagnostics.
function recordRetry(message) {
  try { appendFileSync(errorLog, `\n${new Date().toISOString()}  ${message}\n`) }
  catch (error) { console.error(message, error.message) }
}

export async function referenceTranscript(file, key, model, listen, report = recordRetry) {
  const start = Date.now()
  const failures = []
  for (let attempt = 1; attempt <= 2; attempt++) {
    let response
    try { response = await listen() } catch (error) {
      if (error instanceof Stopped) throw error
      failures.push('engine failure: ' + error.message)
      break
    }
    const { output, id } = response
    const texts = transcripts(output)
    if (texts.get(id)) return texts.get(id)
    const ids = output.split(/\r?\n/).filter(line => line.startsWith('request_id=')).map(line => line.slice(11).trim())
    const status = !output.trim() ? 'empty stdout' : !ids.includes(id) ? 'missing request ID' : !texts.has(id) ? 'missing text_output' : 'empty text_output'
    failures.push(`exit 0, ${status} (expected ${id}, ${ids.length} IDs, ${Buffer.byteLength(output)} stdout bytes)`)
    if (texts.has(id)) break // An explicit empty transcript is a valid response.
    if (attempt === 1) report(`Retrying reference ${file} [${key}], ${model} (en), ${Date.now() - start} ms, ${failures[0]}`)
  }
  const reason = failures.join(' then ')
  const elapsed = Date.now() - start
  let audio
  try {
    const wav = readWav(file)
    audio = `${wav.rate} Hz, ${(wav.samples.length / wav.rate).toFixed(2)} s, speech ${speechLevel(wav).toFixed(1)} dB, peak ${peakLevel(wav).toFixed(1)} dB`
  } catch (error) { audio = error.message }
  throw new Error(`Reference transcription failed for ${file} [${key}]. ${model} (en), ${elapsed} ms, ${reason}. ${audio}. Check the reference or name it with its exact words in clip.json, see docs/voices.md.`)
}
