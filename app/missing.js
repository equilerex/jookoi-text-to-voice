// What is not generated yet, per document, in the order it is to be made.
import { VOICE_ORDER, isRegen } from './config.js'

const rankOf = ({ scripts }) => {
  const voices = [...new Set(scripts.map(({ voice }) => voice))]
  const rank = voices.length === 1 ? VOICE_ORDER.indexOf(voices[0].toLowerCase()) : -1
  return rank < 0 ? VOICE_ORDER.length : rank
}
const twinKey = ({ name, voice, text }) => JSON.stringify([name, voice, text.replace(/\s+/g, ' ').trim()])

// documents: [{ document, scripts }] with only the scripts that are not made, each with the voice it will get.
// order: document names as the user put them, empty for the usual order. skipped: documents the user left out.
// A script that waits in two documents is made once. A regen document keeps it, because it can only be folded when it is complete. Otherwise the first document does.
export function planMissing(documents, order = [], skipped = []) {
  const waiting = documents.filter(({ scripts }) => scripts.length).map((one) => ({ ...one, wanted: !skipped.includes(one.document) }))
    .sort((a, b) => rankOf(a) - rankOf(b) || a.document.localeCompare(b.document))
  const sorted = waiting.filter(({ document }) => order.includes(document)).sort((a, b) => order.indexOf(a.document) - order.indexOf(b.document))
  // A document the user has not placed yet goes in front of the first one with a later voice.
  for (const one of waiting.filter(({ document }) => !order.includes(document))) {
    const later = sorted.findIndex((other) => rankOf(other) > rankOf(one))
    sorted.splice(later < 0 ? sorted.length : later, 0, one)
  }
  const keeper = new Map()
  for (const { document, scripts, wanted } of [...sorted].sort((a, b) => isRegen(b.document) - isRegen(a.document))) {
    if (wanted) for (const script of scripts) if (!keeper.has(twinKey(script))) keeper.set(twinKey(script), document)
  }
  return sorted.map(({ document, scripts, wanted }) => {
    const own = scripts.filter((script) => (keeper.get(twinKey(script)) ?? document) === document)
    return { document, wanted, scripts: own, elsewhere: scripts.length - own.length, voices: [...new Set(scripts.map(({ voice }) => voice))] }
  }).filter(({ scripts }) => scripts.length)
}

export function moved(names, name, step) {
  const from = names.indexOf(name)
  const to = from + step
  if (from < 0 || to < 0 || to >= names.length) return names
  const result = [...names]
  result.splice(to, 0, ...result.splice(from, 1))
  return result
}
