import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cutAtPauses, writeWav } from './audio.js'
import { listenAround, transcribeInPieces } from './engine.js'

test('a recording the listener gives up on is heard empty, the others are kept', async () => {
  const listen = async (files) => {
    if (files.includes('bad')) throw new Error('audiocpp_cli failed: Canary reached max_tokens before EOS')
    return files.map((file) => `heard ${file}`)
  }
  assert.deepEqual(await listenAround(['a', 'b', 'bad', 'c'], listen), ['heard a', 'heard b', '', 'heard c'])
  assert.deepEqual(await listenAround([], listen), [])
})

test('any other failure still stops the run', async () => {
  await assert.rejects(listenAround(['a', 'b'], async () => { throw new Error('out of memory') }), /out of memory/)
})

// Tone with a pause of half a second after 15 and after 30 seconds.
const tone = (seconds, rate = 1000) => ({ rate, samples: Float32Array.from({ length: seconds * rate }, (_, index) => (index / rate) % 15 > 14.5 ? 0 : Math.sin(index)) })

test('a long recording is cut in its pauses and nothing is lost', () => {
  const pieces = cutAtPauses(tone(40), 20)
  assert.deepEqual(pieces.map(({ samples }) => Math.floor(samples.length / 1000)), [14, 15, 10])
  assert.equal(pieces.reduce((sum, { samples }) => sum + samples.length, 0), 40_000)
  assert.equal(cutAtPauses(tone(10), 20).length, 1)
})

test('the pieces of each recording are heard together, in order', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'pieces-'))
  try {
    const files = [join(folder, 'long.wav'), join(folder, 'short.wav')]
    writeWav(files[0], tone(40))
    writeWav(files[1], tone(5))
    assert.deepEqual(await transcribeInPieces(files, async (pieces) => pieces.map((_, index) => index === 1 ? '' : `piece${index}`)), ['piece0 piece2', 'piece3'])
  } finally { rmSync(folder, { recursive: true, force: true }) }
})
