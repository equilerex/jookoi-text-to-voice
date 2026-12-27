// Reads one script. It is performed whole, with one optional [direction: ...] line that holds its scene.
import { readSettings } from './document.js'

const DIRECTION = /^\s*\[direction:\s*(.+?)\s*\]\s*$/i
const EVENTS = ['sigh', 'laugh', 'cough', 'clears throat'] // sounds the voice model performs, written as (sigh)

export function readPassage(source) {
  const { lines, first } = readSettings(source)
  const body = lines.slice(first)
  const directions = body.map((line) => line.match(DIRECTION)?.[1]).filter(Boolean)
  if (directions.length > 1) throw new Error('A script has at most one [direction: ...] line')
  const text = body.filter((line) => !DIRECTION.test(line) && !/^\s*(\/\/|#)/.test(line)).join('\n').replace(/\n{2,}/g, '\n\n').trim()
  const cue = text.match(/\[[^\]]*\]/)
  if (cue) throw new Error(`Unknown cue ${cue[0]}. A script takes no other cues than one [direction: ...] line`)
  const unknown = [...text.matchAll(/\(([^)]*)\)/g)].find(([, inside]) => !EVENTS.includes(inside.toLowerCase()))
  if (unknown) throw new Error(`Unknown sound ${unknown[0]}. The voice knows (${EVENTS.join('), (')})`)
  if (!text) throw new Error('The script has no text to speak')
  return { direction: directions[0] ?? '', text }
}

// A script holds its own scene only. Who speaks and the pace come from the voice's own voice.json.
export const fullDirection = (scene, { character, pace }) => [character, scene, pace].filter(Boolean).join(' ')

// The words the listener should hear, without the sounds.
export const spokenWords = (text) => text.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
