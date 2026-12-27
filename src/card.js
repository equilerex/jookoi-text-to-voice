// Puts finished tracks into output/audio/, which is laid out like the SD card of an installation, in the format its player needs.
// A clip is never overwritten. An older version of the same script is moved to output/replaced/ first, so audio/ can be copied to the card as it is.
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { readWav, resample, writeWav } from './audio.js'
import { root } from './paths.js'

const REPLACED = '_replaced' // where old versions went before, inside the card folder
const replacedFolder = (folder) => join(dirname(folder), 'replaced')
const slashes = (path) => path.replaceAll('\\', '/')
const hashOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

// { folder, rate, automatic, folders: { "<group>": "<folder on the card>" }, addOns: { "<voice>": "<folder beside default>" } }. automatic: every finished track is copied right away. copiedTo: where the user copies the folder.
export function readCardSettings(file) {
  if (!existsSync(file)) throw new Error('narrations/card.json does not exist. See docs/sd-card.md')
  const { folder: asked, rate, folders, voices = {}, addOns = {}, automatic = false, copiedTo } = JSON.parse(readFileSync(file, 'utf8'))
  const folder = asked && resolve(root, asked)
  if (!folder || !Number.isInteger(rate) || rate <= 0 || !folders) throw new Error('narrations/card.json needs "folder", "rate" and "folders"')
  if (!existsSync(folder)) throw new Error(`The card folder ${folder} does not exist`)
  return { folder, rate, folders, voices, addOns, automatic, copiedTo }
}

// The sample rate the card needs. Undefined without a card, or while card.json cannot be read: a render never fails on that.
export function cardRate(file) {
  try {
    const { rate } = JSON.parse(readFileSync(file, 'utf8'))
    return Number.isInteger(rate) && rate > 0 ? rate : undefined
  } catch { return undefined }
}

// The same recording at the same rate, even when another program converted it.
export function sameSound(a, b) {
  if (a.rate !== b.rate || Math.abs(a.samples.length - b.samples.length) > a.rate * 0.002) return false
  let [difference, power] = [0, 0]
  for (let index = 0; index < Math.min(a.samples.length, b.samples.length); index++) {
    difference += (a.samples[index] - b.samples[index]) ** 2
    power += a.samples[index] ** 2
  }
  return difference <= power * 0.01
}

function wavFilesIn(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) return entry.name === REPLACED ? [] : wavFilesIn(path)
    return entry.name.toLowerCase().endsWith('.wav') ? [path] : []
  })
}

// Read when first needed, and once.
function clipAt(path) {
  let [audio, hash] = []
  function read() {
    try { return readWav(path) } catch (error) {
      console.warn(`Skipped: ${error.message}`)
      return { rate: 0, samples: new Float32Array(0) }
    }
  }
  return { path, get audio() { return audio ??= read() }, get hash() { return hash ??= hashOf(path) } }
}

const readLog = (file) => existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []

// Where the log says each script is on the card, the newest copy first: name to [{ file, made }].
export function cardPlaces(logFile, folder) {
  const last = new Map(readLog(logFile).map((entry) => [entry.file, entry]))
  const present = [...last.values()].filter(({ file }) => existsSync(join(folder, file))).sort((a, b) => b.made - a.made)
  return Map.groupBy(present, ({ name }) => name)
}

// "Title.wav", then "Title (2).wav". Card file systems ignore case.
function freePath(wanted, taken) {
  for (let count = 1; ; count++) {
    const path = count === 1 ? wanted : wanted.replace(/\.wav$/i, ` (${count}).wav`)
    if (!existsSync(path) && !taken.has(path.toLowerCase())) return path
  }
}

// "6. Creatures — The Fireworks" in the group Creatures is "The Fireworks.wav". Plain dashes, the card player may not know the long one.
export function clipName(name, group) {
  const title = name.replace(/^\d+(\.\d+)*\.?\s*(—\s*)?/, '')
  const [category, ...rest] = title.split(' — ')
  const short = rest.length && group.startsWith(category) ? rest.join(' — ') : title
  return `${short.replaceAll('—', '-') || name}.wav`
}

// A voice with its own button gets its normal scripts there. Easter eggs take every voice.
// A voice in addOns shares the buttons, but only at some hours: its scripts go to that folder instead of default.
export function folderFor({ group, voice }, { folders, voices = {}, addOns = {} }) {
  const folder = folders[group]
  if (!folder || folder.startsWith('easter-egg/')) return folder
  if (voices[voice]) return voices[voice]
  return addOns[voice] ? folder.replace(/\/default$/, `/${addOns[voice]}`) : folder
}

// scripts: [{ name, group, voice, trackFile }]. earlierTracks(name) returns the tracks other documents hold for the same script.
// chosen: the user picked these tracks, so they also replace a newer one.
// Each step is { name, state, trackFile, audio, targets }. States: new, replace, on card, newer on card, no folder, not made, not made, old on card.
export function planCard(scripts, { folder, rate, folders, voices, addOns }, { earlierTracks = () => [], logFile, chosen = false }) {
  const clips = wavFilesIn(folder).map(clipAt)
  const clipOf = new Map(clips.map((clip) => [clip.path, clip]))
  const log = readLog(logFile)
  // A script can be renamed, and another one can get its old name. A clip belongs to the last name it was copied under.
  const lastName = new Map(log.map(({ hash, name }) => [hash, name]))
  const taken = new Set()
  // A clip that was put on the card at another rate is recognized too.
  function readTrack(file) {
    const original = readWav(file)
    const audio = resample(original, rate)
    return { audio, onCard: () => clips.filter((clip) => sameSound(audio, clip.audio) || sameSound(original, clip.audio)).map(({ path }) => path) }
  }

  // Clips on the card that hold this script, and when their track was made.
  function versionsOf(name) {
    const found = new Map()
    const add = (path, made) => found.set(path, Math.max(made, found.get(path) ?? 0))
    const copied = log.filter((entry) => entry.name === name && lastName.get(entry.hash) === name)
    for (const { file, hash, made } of copied) {
      const clip = clipOf.get(join(folder, file))
      if (clip?.hash === hash) add(clip.path, made)
      else clips.filter((other) => other.hash === hash).forEach(({ path }) => add(path, made)) // moved by hand
    }
    for (const track of earlierTracks(name).filter(existsSync)) {
      readTrack(track).onCard().forEach((path) => add(path, statSync(track).mtimeMs))
    }
    return [...found].map(([path, made]) => ({ path, made }))
  }

  // The log knows this very track, and the clip was not changed since. Nothing has to be converted and compared.
  function copiesOf(name, trackFile) {
    if (!existsSync(trackFile)) return []
    const made = statSync(trackFile).mtimeMs
    return log.filter((entry) => entry.name === name && entry.made === made && clipOf.get(join(folder, entry.file))?.hash === entry.hash).map(({ file }) => join(folder, file))
  }

  return scripts.map(({ name, group, voice, trackFile }) => {
    const copies = [...new Set(copiesOf(name, trackFile))]
    if (copies.length) return { name, state: 'on card', targets: copies }
    const versions = versionsOf(name)
    const placed = versions.map(({ path }) => path)
    if (!existsSync(trackFile)) return { name, state: placed.length ? 'not made, old on card' : 'not made', targets: placed }
    const { audio, onCard } = readTrack(trackFile)
    const same = onCard()
    const made = statSync(trackFile).mtimeMs
    const older = versions.filter((version) => (chosen || version.made < made) && !same.includes(version.path)).map(({ path }) => path)
    if (older.length) return { name, state: 'replace', trackFile, audio, targets: older }
    if (same.length) return { name, state: 'on card', targets: same }
    if (placed.length) return { name, state: 'newer on card', targets: placed }
    const place = folderFor({ group, voice }, { folders, voices, addOns })
    if (!place) return { name, state: 'no folder', targets: [] }
    const target = freePath(join(folder, place, clipName(name, group)), taken)
    taken.add(target.toLowerCase())
    return { name, state: 'new', trackFile, audio, targets: [target] }
  })
}

// Takes the clips of these scripts off the card. Only clips that are still what the log says. Returns where they were.
export function setAside(names, { folder }, logFile) {
  const last = new Map(readLog(logFile).map((entry) => [entry.file, entry]))
  return [...last.values()].flatMap(({ name, file, hash }) => {
    const path = join(folder, file)
    if (!names.includes(name) || !existsSync(path) || hashOf(path) !== hash) return []
    const aside = freePath(join(replacedFolder(folder), file), new Set())
    mkdirSync(dirname(aside), { recursive: true })
    renameSync(path, aside)
    return [file]
  })
}

// Returns what was copied: [{ name, file, replaced }].
export function copyToCard(steps, { folder }, logFile) {
  const copied = []
  for (const { name, state, trackFile, audio, targets } of steps) {
    if (state !== 'new' && state !== 'replace') continue
    for (const target of targets) {
      const file = slashes(relative(folder, target))
      const aside = state === 'replace' ? freePath(join(replacedFolder(folder), file), new Set()) : undefined
      if (aside) {
        mkdirSync(dirname(aside), { recursive: true })
        renameSync(target, aside)
      }
      if (existsSync(target)) throw new Error(`${file} appeared on the card meanwhile. Nothing was overwritten`)
      mkdirSync(dirname(target), { recursive: true })
      try { writeWav(target, audio) } catch (error) {
        if (aside && !existsSync(target)) renameSync(aside, target)
        throw error
      }
      mkdirSync(dirname(logFile), { recursive: true })
      appendFileSync(logFile, `${JSON.stringify({ at: new Date().toISOString(), name, file, hash: hashOf(target), made: statSync(trackFile).mtimeMs, track: slashes(trackFile), ...(aside && { replaced: slashes(relative(dirname(folder), aside)) }) })}\n`)
      copied.push({ name, file, replaced: Boolean(aside) })
    }
  }
  return copied
}
