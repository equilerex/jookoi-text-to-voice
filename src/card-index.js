// The list of every clip that is or was on the card: narrations/generated/card-index.json. Written by the tool after every change of the card.
// A clip is found by the fingerprint of its sound file, so it is recognized after a move or a new name.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { writeSafely } from './safe-file.js'

const EGGS = 'easter-egg'
const slashes = (path) => path.replaceAll('\\', '/')
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null } }
const oneRecording = ({ name, made }) => `${name}@${Math.floor(made)}`

// Files that did not change since the last list are not read again.
function clipsIn(folder, known) {
  return ['types', EGGS].filter((part) => existsSync(join(folder, part))).flatMap((part) => readdirSync(join(folder, part), { recursive: true }).map((file) => `${part}/${slashes(file)}`))
    .filter((file) => file.toLowerCase().endsWith('.wav')).sort().map((file) => {
      const { size, mtimeMs } = statSync(join(folder, file))
      const modified = Math.floor(mtimeMs)
      const before = known.get(file)
      const same = before?.size === size && before.modified === modified
      return { file, size, modified, hash: same ? before.hash : createHash('sha256').update(readFileSync(join(folder, file))).digest('hex') }
    })
}

// "types/04_groups/evening/x.wav" is the button Groups in its mode evening. A clip directly in an easter egg folder is in the mode default.
function placeOf({ file, size, modified }, buttons, when) {
  const [part, folder, ...rest] = file.split('/')
  const mode = rest.length > 1 ? rest[0] : 'default'
  const place = { file, on: part === EGGS ? 'easter egg' : 'button', category: part === EGGS ? folder : buttons.get(folder) ?? folder, mode }
  return { ...place, ...(mode !== 'default' && { when: when(dirname(file)) }), size, modified }
}

// log: entries of the card log. scripts: [{ name, title, group, voice, document }]. spoken: what readGenerated() gives.
// events: [{ id, name, hashes, isCard }]. isCard: this card is the one of that event. previous: the last list, to skip unchanged files.
function buildCardIndex({ folder, folders, log, scripts, spoken, events = [], trackName = (file) => file, previous }) {
  const known = new Map((previous?.clips ?? []).flatMap(({ hash, places }) => places.map((place) => [place.file, { ...place, hash }])))
  const buttons = new Map(Object.entries(folders).filter(([, path]) => /^types\/[^/]+\/default$/.test(path)).map(([group, path]) => [path.split('/')[1], group]))
  const windows = new Map()
  const when = (path) => { if (!windows.has(path)) windows.set(path, readJson(join(folder, path, 'config.json'))); return windows.get(path) }

  const texts = Map.groupBy(spoken, ({ track }) => track)
  const textsByName = Map.groupBy(spoken, ({ name }) => name)
  const scriptsByName = Map.groupBy(scripts, ({ name }) => name)
  const byHash = new Map(log.map((entry) => [entry.hash, entry]))
  const found = Map.groupBy(clipsIn(folder, known), ({ hash }) => hash)

  // One recording can have several fingerprints, for example after a change of the sample rate.
  const recordings = Map.groupBy(byHash.values(), oneRecording)
  const clips = [...recordings.values()].map((entries) => {
    const last = entries.at(-1)
    const hashes = entries.map(({ hash }) => hash)
    const places = hashes.flatMap((hash) => found.get(hash) ?? []).map((clip) => placeOf(clip, buttons, when))
    const track = last.track && trackName(last.track)
    const text = texts.get(track)?.at(-1) ?? textsByName.get(last.name)?.at(-1)
    const own = scriptsByName.get(last.name) ?? []
    const script = own.find(({ voice }) => voice === text?.voice) ?? own[0]
    return {
      hash: hashes.find((hash) => found.has(hash)) ?? last.hash,
      ...(hashes.length > 1 && { otherHashes: hashes.filter((hash) => hash !== (hashes.find((one) => found.has(one)) ?? last.hash)) }),
      fileName: basename(places[0]?.file ?? last.file),
      name: last.name,
      title: script?.title ?? last.name,
      voice: text?.voice || script?.voice || '',
      document: script?.document ?? '',
      group: script?.group ?? '',
      onCard: places.length > 0,
      places,
      ...(!places.length && { lastPlace: last.file }),
      events: events.filter((event) => event.isCard ? places.length : hashes.some((hash) => event.hashes.has(hash))).map(({ id }) => id),
      made: new Date(last.made).toISOString(),
      track: track ?? '',
      direction: text?.direction ?? script?.direction ?? '',
      text: text?.text ?? script?.text ?? '',
    }
  })
  const unknown = [...found].filter(([hash]) => !byHash.has(hash)).flatMap(([, files]) => files.map(({ file }) => file))
  clips.sort((a, b) => b.onCard - a.onCard || ((a.places[0]?.file ?? a.name) < (b.places[0]?.file ?? b.name) ? -1 : 1))
  return { note: 'Written by the tool. Do not edit it. Make it again with: npm run index', events: events.map(({ id, name }) => ({ id, name })), unknown, clips }
}

// The events of the preview page, and the fingerprints of the clips each one had.
export function readEvents(site, cardFolder) {
  const events = readJson(join(site, 'events.json')) ?? []
  return events.map(({ id, name, folder }) => ({
    id, name,
    isCard: relative(join(site, '..', folder, 'audio'), cardFolder) === '',
    hashes: new Set((readJson(join(site, 'generated', `${id}.json`))?.clips ?? []).map(({ sourceHash }) => sourceHash)),
  }))
}

// The newest clip on the card of every script in its voice, by scriptKey. It counts as a track when output/ has none.
export const scriptKey = ({ document, name, voice }) => JSON.stringify([document, name, voice])
export function clipsByScript(indexFile, cardFolder) {
  const found = new Map()
  for (const { places, made, ...clip } of readJson(indexFile)?.clips ?? []) {
    const place = places.find(({ file }) => existsSync(join(cardFolder, file)))
    const key = scriptKey(clip)
    if (place && !(found.get(key)?.made > Date.parse(made))) found.set(key, { file: place.file, made: Date.parse(made), direction: clip.direction, text: clip.text })
  }
  return found
}

export function writeCardIndex(file, facts) {
  const index = buildCardIndex({ ...facts, previous: readJson(file) })
  mkdirSync(dirname(file), { recursive: true })
  writeSafely(file, `${JSON.stringify(index, null, 1)}\n`)
  return index
}
