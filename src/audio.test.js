import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backgroundDistance, finishTrack, peakLevel, resample, setSpeechLevel, speechLevel, trimSilence } from './audio.js'

const tone = (seconds, amplitude, rate = 8000) => Float32Array.from({ length: seconds * rate }, (_, i) => amplitude * Math.sin(i / 3))
const padded = (samples, silence = 8000) => { const all = new Float32Array(samples.length + silence * 2); all.set(samples, silence); return { rate: 8000, samples: all } }

test('silence is trimmed for quiet and loud audio alike', () => {
  for (const amplitude of [0.02, 0.6]) {
    const seconds = trimSilence(padded(tone(1, amplitude))).samples.length / 8000
    assert.ok(seconds > 1 && seconds < 1.4, `${seconds}`)
  }
})

test('background music is detected', () => {
  const speech = padded(tone(3, 0.3))
  const withMusic = { ...speech, samples: speech.samples.map((sample, i) => sample + 0.03 * Math.sin(i / 7)) }
  assert.ok(backgroundDistance(speech) > 35 && backgroundDistance(withMusic) < 30)
})

test('resampling keeps length and level, and setSpeechLevel hits its target', () => {
  const source = { rate: 8000, samples: tone(1, 0.3) }
  const doubled = resample(source, 16000)
  assert.equal(doubled.samples.length, 16000)
  assert.ok(Math.abs(speechLevel(doubled) - speechLevel(source)) < 0.2)
  assert.ok(Math.abs(speechLevel(setSpeechLevel(source, -24)) + 24) < 0.1)
})

test('every track ends up with the same peak and no silence around it', () => {
  for (const amplitude of [0.05, 0.9]) {
    const track = finishTrack(padded(tone(1, amplitude)))
    assert.ok(Math.abs(peakLevel(track) + 1.5) < 0.05)
    assert.ok(track.samples.length < 1.4 * 8000)
  }
})
