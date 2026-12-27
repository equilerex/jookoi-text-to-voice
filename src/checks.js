// Judges takes, so nobody has to pick them by hand.
import { readWav, speechSeconds } from './audio.js'
import { expression, pitchTrack } from './expression.js'

// The listener writes Malmö as Malmo, so accents do not count.
const words = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)

// Share of words that were dropped, added or changed. 0 is perfect.
// "co operation" for "cooperation" is only the listener's spelling, so joined and split words count as equal.
export function wordErrors(expected, heard) {
  const [a, b] = [words(expected), words(heard)]
  const errors = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i || j ? i + j : 0))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const options = [errors[i][j - 1] + 1, errors[i - 1][j] + 1, errors[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)]
      if (j > 1 && a[i - 1] === b[j - 2] + b[j - 1]) options.push(errors[i - 1][j - 2])
      if (i > 1 && a[i - 2] + a[i - 1] === b[j - 1]) options.push(errors[i - 2][j - 1])
      errors[i][j] = Math.min(...options)
    }
  }
  return errors[a.length][b.length] / Math.max(1, a.length)
}

// 1 is the same voice. Different people usually land below 0.5.
export function voiceMatch(a, b) {
  let [dot, lengthA, lengthB] = [0, 0, 0]
  for (let index = 0; index < a.length; index++) { dot += a[index] * b[index]; lengthA += a[index] ** 2; lengthB += b[index] ** 2 }
  return dot / Math.sqrt(lengthA * lengthB)
}

export function averageVoiceprint(prints) {
  return prints[0].map((_, index) => prints.reduce((sum, print) => sum + print[index] / Math.hypot(...print), 0) / prints.length)
}

// How many semitones the first two seconds sit above the rest. A take now and then starts in a squeak that is not the voice.
function openingLeap(audio) {
  const track = pitchTrack(audio).map(({ pitch }) => pitch)
  const middle = (part) => { const heard = part.filter((pitch) => pitch !== undefined).sort((a, b) => a - b); return heard.length < 40 ? undefined : heard[heard.length >> 1] }
  const [first, rest] = [middle(track.slice(0, 100)), middle(track.slice(100))]
  return first === undefined || rest === undefined ? 0 : first - rest
}

export function soundCheck(file, text) {
  const audio = readWav(file)
  const clipped = audio.samples.reduce((count, sample) => count + (Math.abs(sample) > 0.985 ? 1 : 0), 0)
  const { pitchRange, levelRange, middlePitch, silence } = expression(audio)
  const opening = openingLeap(audio)
  return { clipped, pace: text.length / Math.max(0.2, speechSeconds(audio)), pitchRange, levelRange, middlePitch, opening, silence }
}

// A take may word things differently, that is part of the performance. Above this share it is no longer the script: gibberish, silence or a large part missing.
const MOST_CHANGED = 0.25
const LOWEST_MATCH = 0.6 // now and then a take comes out in another voice. A voice.json can set its own
const soundsLikeVoice = ({ match, lowestMatch = LOWEST_MATCH }) => match >= lowestMatch
export const saysTheScript = ({ errors }) => errors <= MOST_CHANGED
export const isGood = (take) => saysTheScript(take) && take.clipped <= 5 && soundsLikeVoice(take)

// What a person should listen for in a take that is not good.
export function problemOf(take) {
  if (isGood(take)) return undefined
  if (!saysTheScript(take)) return take.heard ? `A large part is missing or cannot be understood. Heard: "${take.heard}"` : 'The word check could not make out the words'
  return take.clipped > 5 ? 'Slightly distorted' : `May not sound like the voice. Match ${take.match.toFixed(2)}, usual is ${take.lowestMatch ?? LOWEST_MATCH} or more`
}

// All reasons a take is not good, with the numbers, for the failure log.
export function failuresOf(take) {
  const { errors, heard, clipped, match, lowestMatch = LOWEST_MATCH } = take
  return [
    ...(saysTheScript(take) ? [] : [heard ? { reason: 'words', detail: `${Math.round(errors * 100)}% differs. Heard: "${heard}"` } : { reason: 'nothing heard', detail: 'the listener made out no words' }]),
    ...(clipped > 5 ? [{ reason: 'distorted', detail: `${clipped} clipped samples` }] : []),
    ...(soundsLikeVoice(take) ? [] : [{ reason: 'other voice', detail: `match ${match.toFixed(2)}, needs ${lowestMatch}` }]),
  ]
}

const CLOSE_ENOUGH = 0.72 // above this, more likeness only rewards flat takes

// Higher is better: right words first, then clean sound, the voice, a lively delivery and a natural pace.
export function score({ errors, clipped, match, pace, pitchRange = 0, levelRange = 0, opening = 0 }, usualPace) {
  const lively = 0.02 * Math.min(levelRange, 18) + 0.01 * Math.min(pitchRange, 18)
  const paceDifference = Math.abs(Math.log(pace / usualPace))
  return Math.min(match, CLOSE_ENOUGH) + lively - 0.04 * Math.max(0, opening - 3) - 3 * errors - (clipped > 5 ? 0.5 : 0) - Math.max(0, paceDifference - 0.2)
}
