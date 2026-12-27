// Measures how lively a delivery is: how far the pitch and loudness move.
import { resample } from './audio.js'

const RATE = 8000
const FRAME = 400 // 50 ms
const HOP = 160 // 20 ms
const percentile = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]

// Pitch per 20 ms in semitones, or undefined where there is no voiced sound.
export function pitchTrack(audio) {
  const { samples } = resample(audio, RATE)
  const frames = []
  for (let start = 0; start + FRAME * 2 <= samples.length; start += HOP) {
    let power = 0
    for (let i = 0; i < FRAME; i++) power += samples[start + i] ** 2
    frames.push({ start, power })
  }
  const floor = frames.reduce((most, { power }) => Math.max(most, power), 0) * 1e-3
  return frames.map(({ start, power }) => {
    const db = 10 * Math.log10(power + 1e-9)
    if (power <= floor) return { db, pitch: undefined, speech: false }
    let best = 0
    const strength = new Float64Array(116)
    for (let lag = 22; lag <= 115; lag++) { // 70 to 360 Hz
      let [cross, other] = [0, 0]
      for (let i = 0; i < FRAME; i++) { cross += samples[start + i] * samples[start + i + lag]; other += samples[start + i + lag] ** 2 }
      strength[lag] = cross / Math.sqrt(power * other + 1e-12)
      best = Math.max(best, strength[lag])
    }
    if (best < 0.6) return { db, pitch: undefined, speech: true }
    let lag = 23
    while (lag < 114 && !(strength[lag] > best * 0.9 && strength[lag] >= strength[lag - 1] && strength[lag] >= strength[lag + 1])) lag++
    return { db, pitch: 12 * Math.log2(RATE / lag / 100), speech: true }
  })
}

export function expression(audio) {
  const track = pitchTrack(audio)
  const pitches = track.map(({ pitch }) => pitch).filter((pitch) => pitch !== undefined).sort((a, b) => a - b)
  const levels = track.filter(({ speech }) => speech).map(({ db }) => db).sort((a, b) => a - b)
  if (pitches.length < 10) return { pitchRange: 0, levelRange: 0, middlePitch: 0, silence: 0 }
  return {
    pitchRange: percentile(pitches, 0.9) - percentile(pitches, 0.1), // semitones
    levelRange: percentile(levels, 0.95) - percentile(levels, 0.3), // dB
    middlePitch: 100 * 2 ** (percentile(pitches, 0.5) / 12), // Hz
    silence: track.filter(({ speech }) => !speech).length / track.length,
  }
}
