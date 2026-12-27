// The record of every text that was made into a track: narrations/generated/generated-texts.md.
// A document can change after its track was made. This file says what the track really speaks. Entries are added, and only npm run fold and deleting on the page take old ones out.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { writeSafely } from './safe-file.js'

const HEADER = `<!--
Every text that was made into a track, oldest first. Written by the tool after each track, so do not edit it.
The last entry of a track is what it speaks now. Tracks are in output/. Missing entries are added with: npm run texts
-->
`
const oneLine = (text) => text.replace(/\s+/g, ' ').trim()
const slashes = (path) => path.replaceAll('\\', '/')
const same = (a, b) => oneLine(a) === oneLine(b)

export function readGenerated(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split(/^## /m).slice(1).map((part) => {
    const [name, ...lines] = part.split('\n')
    const note = (key) => lines.find((line) => line.startsWith(`// ${key}: `))?.slice(key.length + 5) ?? ''
    const direction = lines.find((line) => line.startsWith('[direction: '))?.slice(12, -1) ?? ''
    const text = lines.filter((line) => !line.startsWith('// ') && !line.startsWith('[direction: ')).join('\n').trim()
    return { name, voice: note('Voice'), track: note('Track'), made: note('Made'), source: note('Source'), direction, text }
  })
}

// Track path, with forward slashes, to what it speaks now.
export const spokenByTrack = (entries) => new Map(entries.map((entry) => [entry.track, entry]))
export const spokenBy = (track, spoken) => spoken.get(slashes(track))

// entry: { name, voice, track, made, source, direction, text }. The same text for the same track is written once.
export function recordGenerated(file, entry) {
  const { name, voice, made, source, direction, text } = entry
  const track = slashes(entry.track)
  const last = spokenByTrack(readGenerated(file)).get(track)
  if (last && same(last.text, text) && same(last.direction, direction)) return false
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    appendFileSync(file, HEADER)
  }
  const notes = [['Voice', voice], ['Track', track], ['Made', new Date(made).toISOString()], ['Source', source]].filter(([, value]) => value)
  appendFileSync(file, `\n## ${name}\n\n${notes.map(([key, value]) => `// ${key}: ${value}`).join('\n')}\n\n${direction ? `[direction: ${oneLine(direction)}]\n\n` : ''}${text.trim()}\n`)
  return true
}

// The track at from took the place of the one at to. What the old one spoke is taken out.
export function moveRecord(file, from, to) {
  if (!existsSync(file)) return
  const isOf = (part, track) => part.split(/\r?\n/).includes(`// Track: ${slashes(track)}`)
  const [header, ...parts] = readFileSync(file, 'utf8').split(/^(?=## )/m)
  if (!parts.some((part) => isOf(part, from))) return
  writeSafely(file, header + parts.filter((part) => !isOf(part, to)).map((part) => isOf(part, from) ? part.replace(`// Track: ${slashes(from)}`, () => `// Track: ${slashes(to)}`) : part).join(''))
}

// Takes out what deleted tracks spoke.
export function forgetTracks(file, tracks) {
  if (!existsSync(file)) return
  const gone = new Set(tracks.map((track) => `// Track: ${slashes(track)}`))
  const [header, ...parts] = readFileSync(file, 'utf8').split(/^(?=## )/m)
  const left = parts.filter((part) => !part.split(/\r?\n/).some((line) => gone.has(line)))
  if (left.length < parts.length) writeSafely(file, header + left.join(''))
}

// How a script differs from what its track speaks: '' (same), 'direction', 'words' or 'unknown'.
export function changeSince(entry, { direction, text }) {
  if (!entry) return 'unknown'
  if (!same(entry.text, text)) return 'words'
  return same(entry.direction, direction) ? '' : 'direction'
}
