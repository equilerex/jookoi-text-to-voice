import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flattenNotes } from './flat-notes.js'
import { pitchTrack } from './expression.js'

const rate = 24000
// A voice-like tone that slides up five semitones.
function slide(seconds) {
  let phase = 0
  return { rate, samples: Float32Array.from({ length: seconds * rate }, (_, i) => {
    phase += 2 * Math.PI * 200 * 2 ** ((5 * i) / (seconds * rate) / 12) / rate
    return 0.1 * [1, 2, 3, 4, 5].reduce((sum, harmonic) => sum + Math.sin(phase * harmonic) / harmonic, 0)
  }) }
}
const movement = (audio) => {
  const heard = pitchTrack(audio).map(({ pitch }) => pitch).filter((pitch) => pitch !== undefined).slice(5, -5)
  return Math.max(...heard) - Math.min(...heard)
}

test('a slide becomes one flat note of the same length', async () => {
  const before = slide(1)
  const after = await flattenNotes(before)
  assert.ok(movement(before) > 3, `the slide moves ${movement(before)}`)
  assert.ok(movement(after) < 1, `still moves ${movement(after)}`)
  assert.ok(Math.abs(after.samples.length - before.samples.length) < rate / 50)
})
