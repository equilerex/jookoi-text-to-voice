import { readFileSync } from 'node:fs'
import { writeSafely } from './safe-file.js'

const SPEECH_RANGE_DB = 38 // anything this far below the loudest moment counts as silence
const PEAK_DB = -1.5
const toDb = (value) => 20 * Math.log10(Math.max(value, 1e-9))
const toRatio = (db) => 10 ** (db / 20)

// Reads a 16-bit PCM WAV as mono samples.
export function readWav(path) {
  const file = readFileSync(path)
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WAVE') throw new Error(`${path} is not a WAV file`)
  let format
  for (let offset = 12; offset + 8 <= file.length;) {
    const id = file.toString('latin1', offset, offset + 4)
    const size = file.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ') format = { channels: file.readUInt16LE(body + 2), rate: file.readUInt32LE(body + 4), bits: file.readUInt16LE(body + 14) }
    if (id === 'data') {
      if (format?.bits !== 16) throw new Error(`${path} is ${format?.bits}-bit. Export it as 16-bit PCM WAV`)
      const frames = Math.floor(Math.min(size, file.length - body) / 2 / format.channels)
      const samples = new Float32Array(frames)
      for (let frame = 0; frame < frames; frame++) {
        for (let channel = 0; channel < format.channels; channel++) {
          samples[frame] += file.readInt16LE(body + (frame * format.channels + channel) * 2) / 32768 / format.channels
        }
      }
      return { rate: format.rate, samples }
    }
    offset = body + size + (size % 2)
  }
  throw new Error(`${path} has no audio data`)
}

export function writeWav(path, { rate, samples }) {
  const file = Buffer.alloc(44 + samples.length * 2)
  file.write('RIFF', 0); file.writeUInt32LE(36 + samples.length * 2, 4); file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22)
  file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34)
  file.write('data', 36); file.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((sample, index) => file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + index * 2))
  writeSafely(path, file)
}

function speechWindows({ rate, samples }) {
  const size = Math.round(rate / 50)
  const windows = []
  for (let start = 0; start < samples.length; start += size) {
    const window = samples.subarray(start, start + size)
    const power = window.reduce((sum, sample) => sum + sample * sample, 0) / window.length
    windows.push({ start, end: start + window.length, power })
  }
  const floor = windows.reduce((most, { power }) => Math.max(most, power), 1e-9) * toRatio(-SPEECH_RANGE_DB) ** 2
  return windows.filter(({ power }) => power > floor)
}

export const speechSeconds = (audio) => speechWindows(audio).length / 50

// Cuts a recording at its quietest moments, so that no piece is longer than this many seconds.
export function cutAtPauses({ rate, samples }, longest) {
  const pieces = []
  const [most, pause, step] = [Math.round(longest * rate), Math.round(0.3 * rate), Math.round(0.05 * rate)]
  let from = 0
  while (samples.length - from > most) {
    let [quietest, cut] = [Infinity, from + most]
    for (let start = from + (most >> 1); start + pause <= from + most; start += step) {
      let power = 0
      for (let index = start; index < start + pause; index++) power += samples[index] ** 2
      if (power < quietest) [quietest, cut] = [power, start + (pause >> 1)]
    }
    pieces.push({ rate, samples: samples.slice(from, cut) })
    from = cut
  }
  return [...pieces, { rate, samples: samples.slice(from) }]
}

// Average speech level in dB, ignoring silence.
export function speechLevel(audio) {
  const windows = speechWindows(audio)
  if (!windows.length) return -Infinity
  return toDb(Math.sqrt(windows.reduce((sum, { power }) => sum + power, 0) / windows.length))
}

// How far the sound between words sits below the voice, in dB. Low values mean music, noise or echo.
export function backgroundDistance({ rate, samples }) {
  const size = Math.round(rate / 20)
  const levels = []
  for (let start = 0; start + size <= samples.length; start += size) {
    levels.push(toDb(Math.sqrt(samples.subarray(start, start + size).reduce((sum, sample) => sum + sample * sample, 0) / size)))
  }
  levels.sort((a, b) => a - b)
  return levels[Math.floor(levels.length * 0.8)] - levels[Math.floor(levels.length * 0.05)]
}

export function peakLevel({ samples }) {
  return toDb(samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0))
}

// Cuts the model's own silence at both ends. Keeps room for soft breaths.
export function trimSilence(audio) {
  const windows = speechWindows(audio)
  if (!windows.length) return audio
  const start = Math.max(0, windows[0].start - Math.round(audio.rate * 0.08))
  const end = Math.min(audio.samples.length, windows.at(-1).end + Math.round(audio.rate * 0.2))
  const samples = audio.samples.slice(start, end)
  const fade = Math.min(Math.round(audio.rate * 0.02), Math.floor(samples.length / 2))
  for (let index = 0; index < fade; index++) {
    samples[index] *= index / fade
    samples[samples.length - 1 - index] *= index / fade
  }
  return { rate: audio.rate, samples }
}

export function setSpeechLevel(audio, level) {
  const gain = Math.min(toRatio(level - speechLevel(audio)), toRatio(-1 - peakLevel(audio)))
  return { rate: audio.rate, samples: audio.samples.map((sample) => sample * gain) }
}

// Trims a take and raises it to the same peak as every other track.
export function finishTrack(audio) {
  const { rate, samples } = trimSilence(audio)
  const peak = peakLevel({ samples })
  const gain = peak < -100 ? 1 : toRatio(PEAK_DB - peak)
  return { rate, samples: samples.map((sample) => sample * gain) }
}

// Changes the sample rate with a windowed-sinc filter. Filter weights repeat, so they are computed once per phase.
export function resample({ rate, samples }, newRate) {
  if (rate === newRate) return { rate, samples }
  const divisor = (a, b) => (b ? divisor(b, a % b) : a)
  const up = newRate / divisor(rate, newRate)
  const down = rate / divisor(rate, newRate)
  const cutoff = Math.min(1, up / down)
  const reach = Math.ceil(24 / cutoff)
  const weights = Array.from({ length: up }, (_, phase) => Float64Array.from({ length: 2 * reach + 1 }, (_, tap) => {
    const x = phase / up - (tap - reach)
    if (Math.abs(x) >= reach) return 0
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x)
    return cutoff * sinc * (0.5 + 0.5 * Math.cos(Math.PI * x / reach))
  }))
  const result = new Float32Array(Math.floor(samples.length * up / down))
  for (let index = 0; index < result.length; index++) {
    const position = index * down
    const center = Math.floor(position / up)
    const filter = weights[position % up]
    let sum = 0
    for (let tap = 0; tap <= 2 * reach; tap++) sum += (samples[center + tap - reach] ?? 0) * filter[tap]
    result[index] = sum
  }
  return { rate: newRate, samples: result }
}
