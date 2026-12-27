// Every script in narrations/, where its takes and tracks go, and making a group of them.
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { isRegen } from '../app/config.js'
import { clipsByScript, readEvents, scriptKey, writeCardIndex } from './card-index.js'
import { cardWork } from './card-work.js'
import { cardPlaces, copyToCard, folderFor, planCard, readCardSettings, setAside } from './card.js'
import { askedVoice, splitDocument } from './document.js'
import { changeSince, readGenerated, recordGenerated, spokenBy, spokenByTrack } from './generated.js'
import { doubtAbout, madeFrom, narrateTogether, rejectTakes } from './narrate.js'
import { readPassage } from './passage.js'
import { cardIndexFile, cardLogFile, cardSettingsFile, generatedFile, narrationsFolder, siteFolder, trackNameOfFile, workFolder } from './paths.js'
import { review } from './review.js'
import { logError } from './safe-file.js'
import { SINGLE_RUNS } from './single.js'
import { cleanFormat, formatProblems, tidyFile } from './tidy.js'
import { listVoices, loadVoice } from './voice.js'

const DEFAULT_VOICE = 'david'

export const documentFile = (document) => join(narrationsFolder, `${document}.md`)
export const listDocuments = () => existsSync(narrationsFolder) ? readdirSync(narrationsFolder).filter((file) => file.endsWith('.md')).map((file) => file.slice(0, -3)) : []

// A file without titles is one script, named after the file. Tracks are made in output/work/<document>/<group>/ and go to output/audio/ when they are good. Takes are in output/work/<document>/takes/.
export function scriptsOf(document) {
  const source = readFileSync(documentFile(document), 'utf8')
  const folder = join(workFolder, document)
  const inside = splitDocument(source, document === SINGLE_RUNS || isRegen(document))
  if (!inside) return [{ name: document, title: document, group: '', source, folder, trackFile: join(folder, `${document}.wav`) }]
  return inside.map((script) => ({ ...script, folder: join(folder, 'takes', script.name), trackFile: join(folder, script.group, `${script.name}.wav`) }))
}

// The voice a script asks for. Empty when it asks for one that does not exist.
export function ownVoice(source, voices = listVoices()) {
  const asked = askedVoice(source) ?? DEFAULT_VOICE
  return voices.find((voice) => voice.toLowerCase() === asked.toLowerCase()) ?? ''
}

// The script's own voice makes the main track. Every other voice gets a file and takes of its own beside it.
function filesFor({ source, folder, trackFile }, voice, voices) {
  if (voice === ownVoice(source, voices)) return { folder, trackFile }
  return { folder: join(folder, 'voices', voice), trackFile: trackFile.replace(/\.wav$/, ` (${voice}).wav`) }
}

const trackInfo = (file) => existsSync(file) ? { file: trackNameOfFile(file), made: statSync(file).mtimeMs } : null

// Every voice this script has a finished track in, its own first.
function tracksOf(script, voices) {
  const own = ownVoice(script.source, voices)
  return [...new Set([own, ...voices])].flatMap((voice) => {
    const track = trackInfo(filesFor(script, voice, voices).trackFile)
    return track ? [{ voice, ...track }] : []
  })
}

function cardSettings() {
  try { return existsSync(cardSettingsFile) ? readCardSettings(cardSettingsFile) : undefined } catch (error) { console.error(error.message) }
}

// The finished tracks on the card. output/work/ may be emptied, so a script counts as made when its clip is there.
const cardClips = (settings) => settings ? clipsByScript(cardIndexFile, settings.folder) : new Map()

// A clip can speak in a voice that is gone from voices/, like the Borderland originals.
const clipOf = (clips, document, { name, source }, voice = ownVoice(source)) => clips.get(scriptKey({ document, name, voice: voice || askedVoice(source) }))

// Tells of a document whether a script has a track in its own voice, in output/work/ or output/audio/.
export function madeIn(document) {
  const clips = cardClips(cardSettings())
  return (script) => existsSync(script.trackFile) || Boolean(clipOf(clips, document, script))
}

// Where a script is on the SD card, or will go. Undefined without a card.
function cardReader(settings, clips) {
  if (!settings) return () => undefined
  const places = cardPlaces(cardLogFile, settings.folder)
  return ({ name, group, source }, tracks, document) => {
    const place = places.get(name)?.[0] ?? clipOf(clips, document, { name, source }) // the log does not know clips moved by hand
    return { group, file: place?.file, older: Boolean(place && tracks[0]?.made > place.made), folder: folderFor({ group, voice: ownVoice(source) }, settings) }
  }
}

// What a copy to the card would do with the scripts of a document. A track that waits for a review is left out. The card holds one version of a script, whichever document it came from.
export function planCardFor(document, settings, wanted = () => true, chosen = false) {
  const others = listDocuments().filter((other) => other !== document).flatMap(scriptsOf)
  const earlierTracks = (name) => others.filter((other) => other.name === name).map(({ trackFile }) => trackFile)
  return planCard(scriptsOf(document).filter(wanted).map((script) => ({ ...script, voice: ownVoice(script.source) })).filter(({ name, voice }) => !review.isOpen({ document, name, voice })), settings, { earlierTracks, logFile: cardLogFile, chosen })
}

// Clips on the card whose script was deleted since, or put back on the card after that. Their text is in the document backups.
export function deletedScripts() {
  const known = new Set([...listDocuments().flatMap(scriptsOf), ...readGenerated(generatedFile)].map(({ name }) => name))
  const missing = new Set(cardLog().map(({ name }) => name).filter((name) => !known.has(name)))
  const backups = join(narrationsFolder, '.before-cleanup')
  if (!missing.size || !existsSync(backups)) return []
  const found = new Map()
  for (const file of readdirSync(backups).filter((name) => name.endsWith('.md')).map((name) => join(backups, name)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)) {
    if (found.size === missing.size) break
    for (const script of splitDocument(readFileSync(file, 'utf8'), true) ?? []) {
      if (!missing.has(script.name) || found.has(script.name)) continue
      found.set(script.name, { ...script, ...passageOf(script.source), voice: ownVoice(script.source), document: '' })
    }
  }
  return [...found.values()]
}

const cardLog = () => existsSync(cardLogFile) ? readFileSync(cardLogFile, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []

// The list of every clip on the card. It is made again after every change of the card.
export function indexCard(settings = readCardSettings(cardSettingsFile)) {
  const log = cardLog()
  const scripts = listDocuments().flatMap((document) => scriptsOf(document).map((script) => ({ ...script, document, voice: ownVoice(script.source) }))).sort((a, b) => isRegen(a.document) - isRegen(b.document)).concat(deletedScripts())
  return writeCardIndex(cardIndexFile, { ...settings, log, scripts, spoken: readGenerated(generatedFile), events: readEvents(siteFolder, settings.copiedTo ?? settings.folder), trackName: trackNameOfFile })
}

// Finished tracks go to the card by themselves. Single runs and other voices are tries, they are copied by hand. A card problem never fails a run.
export function updateCard(items, { chosen = false } = {}) {
  const failed = (error, what = '') => { const message = `The SD card was not updated${what}: ${error.message}`; logError(message); console.error(message) }
  let settings
  try { settings = existsSync(cardSettingsFile) && readCardSettings(cardSettingsFile) } catch (error) { return failed(error) }
  if (!settings?.automatic) return
  const documents = listDocuments()
  for (const [document, made] of Map.groupBy(items.filter((item) => item.document !== SINGLE_RUNS), (item) => item.document)) {
    // One document with a problem does not hold up the others.
    try {
      if (!documents.includes(document)) throw new Error(`narrations/${document}.md does not exist any more`)
      const steps = planCardFor(document, settings, ({ name, source }) => made.some((item) => item.name === name && item.voice === ownVoice(source)), chosen)
      for (const { name, file, replaced } of copyToCard(steps, settings, cardLogFile)) console.log(`SD card: ${name} -> ${file}${replaced ? ', the old one is in output/replaced/' : ''}`)
      for (const { name } of steps.filter(({ state }) => state === 'no folder')) console.log(`SD card: ${name} was not copied, its group has no folder in narrations/card.json`)
    } catch (error) { failed(error, ` with ${made.map(({ name }) => name).join(', ')}`) }
  }
  try { indexCard(settings) } catch (error) { failed(error, ' in its index') }
}

// Scripts that are gone leave the card, unless another document still has one of that name. Their clips move to output/replaced/.
export function takeOffCard(names) {
  try {
    if (!existsSync(cardSettingsFile)) return
    const settings = readCardSettings(cardSettingsFile)
    const left = new Set(listDocuments().flatMap(scriptsOf).map(({ name }) => name))
    if (settings.automatic) setAside(names.filter((name) => !left.has(name)), settings, cardLogFile).forEach((file) => console.log(`SD card: ${file} moved to output/replaced/`))
    if (settings.automatic) indexCard(settings)
  } catch (error) { logError(`The SD card was not updated: ${error.message}`); console.error(`The SD card was not updated: ${error.message}`) }
}

// A text that cannot be made is still shown.
function passageOf(source) {
  try { return readPassage(source) } catch { return { direction: '', text: source.trim() } }
}

// The same title in another document is another version of the same script.
// tracks: what counts for this script, its own track or one elsewhere that speaks exactly this text. versions: every recording there is.
export function library() {
  const voices = listVoices()
  const settings = cardSettings()
  const clips = cardClips(settings)
  const cardOf = cardReader(settings, clips)
  const spoken = spokenByTrack(readGenerated(generatedFile))
  const documents = listDocuments().map((document) => ({ document, scripts: scriptsOf(document).map((script) => {
    const tracks = tracksOf(script, voices)
    const voice = ownVoice(script.source, voices)
    const clip = clipOf(clips, document, script, voice)
    const isCopy = clip && tracks.some((track) => track.voice === voice && Math.floor(track.made) === clip.made)
    return { ...script, tracks: clip && !isCopy ? [...tracks, { voice, file: clip.file, made: clip.made, onCard: true, says: clip }] : tracks }
  }) }))
  const recordings = Map.groupBy(documents.flatMap(({ document, scripts }) => scripts.flatMap(({ name, tracks }) => tracks.map((track) => ({ document, name, ...track })))), ({ name }) => name)
  return documents.map(({ document, scripts: found }) => {
    const source = readFileSync(documentFile(document), 'utf8')
    const scripts = found.map((script) => {
      const { direction, text } = passageOf(script.source)
      const versions = (recordings.get(script.name) ?? []).map(({ name, says, ...track }) => {
        const entry = says ?? spokenBy(track.file, spoken)
        const change = changeSince(entry, { direction, text })
        return { ...track, change, ...(entry && change && { spoken: { direction: entry.direction, text: entry.text } }) }
      }).sort((a, b) => b.made - a.made)
      const own = versions.filter((version) => version.document === document)
      const tracks = [...new Set(versions.map(({ voice }) => voice))].flatMap((voice) => {
        const ofVoice = (list) => list.filter((version) => version.voice === voice)
        return ofVoice(own).find(({ change }) => !change) ?? ofVoice(versions).find(({ change }) => !change) ?? ofVoice(own)[0] ?? []
      }).map(({ spoken: _, ...track }) => track)
      return {
        name: script.name, title: script.title, group: script.group, cutOff: script.cutOff, direction, text, versions, tracks,
        asked: askedVoice(script.source) ?? '', voice: ownVoice(script.source, voices), card: cardOf(script, tracks, document),
      }
    })
    return { document, changed: statSync(documentFile(document)).mtimeMs, scripts, problems: formatProblems(source, voices), fixable: cleanFormat(source) !== source }
  }).sort((a, b) => b.changed - a.changed)
}

export function tidyDocument({ document }) {
  if (!listDocuments().includes(document)) throw new Error(`"${document}" was not found`)
  tidyFile(documentFile(document))
  return library()
}

const findScript = ({ document, name }) => {
  const script = scriptsOf(document).find((one) => one.name === name)
  if (!script) throw Object.assign(new Error(`"${name}" is not in narrations/${document}.md any more`), { gone: true })
  return script
}

const recordTrack = ({ name, source, voice, trackFile }) => {
  const track = trackInfo(trackFile)
  return recordGenerated(generatedFile, { name, voice, track: track.file, made: track.made, ...readPassage(source) })
}

// Adds tracks that were made without being recorded. Only where the takes prove that they were made from the text as it is now.
export function recordMissing() {
  const voices = listVoices()
  const spoken = spokenByTrack(readGenerated(generatedFile))
  const result = { added: 0, unknown: [] }
  for (const document of listDocuments()) {
    for (const script of scriptsOf(document)) {
      for (const { voice, file } of tracksOf(script, voices)) {
        if (spokenBy(file, spoken)) continue
        const { folder, trackFile } = filesFor(script, voice, voices)
        let proven = false
        try { proven = Boolean(voice) && madeFrom(script.source, voice, folder) } catch { /* counts as unknown */ }
        if (proven && recordTrack({ name: script.name, source: script.source, voice, trackFile })) result.added++
        else result.unknown.push(file)
      }
    }
  }
  return result
}

// Puts up doubtful tracks from before there was a review.
export function reviewEarlier() {
  const voices = listVoices()
  return review.addEarlier(listDocuments().flatMap((document) => scriptsOf(document).flatMap((script) => tracksOf(script, voices).flatMap(({ voice, file, made }) => {
    let problem
    try { problem = voice && doubtAbout(script.source, voice, filesFor(script, voice, voices).folder) } catch { /* a text or voice that cannot be read has no known takes */ }
    return problem ? [{ document, name: script.name, title: script.title, voice, track: { file, made }, problem }] : []
  }))))
}

// Every file made for a script: its tracks in all voices, and all its takes. Returns the tracks as the record names them.
export function deleteAudio(script) {
  const voices = listVoices()
  const tracks = [...new Set([ownVoice(script.source, voices), ...voices])].map((voice) => filesFor(script, voice, voices).trackFile)
  for (const file of [...tracks, script.folder]) rmSync(file, { recursive: true, force: true, maxRetries: 5 })
  return tracks.map(trackNameOfFile)
}
export const trackNameOf = ({ document, name, voice }) => trackNameOfFile(filesFor(scriptsOf(document).find((one) => one.name === name), voice, listVoices()).trackFile)

// The user does not want this track. Its takes stay on disk, but are not used again.
export function throwAwayTrack({ document, name, voice }) {
  const script = listDocuments().includes(document) && scriptsOf(document).find((one) => one.name === name)
  if (!script) return
  const { folder, trackFile } = filesFor(script, voice, listVoices())
  rmSync(trackFile, { force: true, maxRetries: 5 })
  rejectTakes(folder)
}

export const isTrackName = (name) => existsSync(join(workFolder, SINGLE_RUNS)) && readdirSync(join(workFolder, SINGLE_RUNS), { recursive: true }).some((file) => basename(file).toLowerCase() === `${name.toLowerCase()}.wav`)

// Checks what the page selected and names it for the queue.
export function chosenScripts(selected, takes) {
  if (!Array.isArray(selected) || !selected.length) throw new Error('Select at least one script')
  const documents = listDocuments()
  const voices = listVoices()
  return selected.map(({ document, name, voice }) => {
    if (!documents.includes(document)) throw new Error(`"${document}" was not found`)
    const script = findScript({ document, name })
    if (!voices.includes(voice)) throw new Error(`Choose a voice for "${script.title}"`)
    return { document, name, title: script.title, voice, takes, again: existsSync(filesFor(script, voice, voices).trackFile) } // picking a finished script means new takes
  })
}

// Reads a queued script as it is now, right before it is made. What is wrong with the text or the voice shows here, where another try would not help.
export function prepareItem({ document, name, voice, takes, again }) {
  const script = findScript({ document, name })
  if (script.cutOff) throw new Error(`The text is cut off at "${script.cutOff.slice(-40)}"`)
  if (!voice) throw new Error(`There is no voice "${askedVoice(script.source) ?? DEFAULT_VOICE}"`)
  loadVoice(voice)
  readPassage(script.source)
  return { source: script.source, voice, ...filesFor(script, voice, listVoices()), takes, again }
}

// group: [{ item, files }], files as prepareItem returns them. Returns { finishing } when the graphics card is free for the next group.
export async function renderGroup(group, { onDone, onError }) {
  const made = []
  const { finishing } = await narrateTogether(group.map(({ files }) => files), {
    onDone(index, { seconds, problem }) {
      const { item, files } = group[index]
      console.log(`Done: ${item.title} (${seconds.toFixed(0)} s)${problem ? `. Check this one. ${problem}` : ''}`)
      // A record that cannot be written must not lose the track. npm run texts adds it later.
      try { recordTrack({ name: item.name, ...files }) } catch (error) { logError(`${item.title}: the text was not recorded. ${error.message}`) }
      const track = trackInfo(files.trackFile)
      // A doubtful track is kept, but goes to the card only when the user keeps it.
      try { review.judge({ ...item, track, problem }) } catch (error) { logError(`${item.title}: could not be put up for review. ${error.message}`) }
      if (!problem) made.push(item)
      onDone(item, { track, problem })
    },
    onError: (index, error) => onError(group[index].item, error),
  })
  return { finishing: finishing.then(() => cardWork('update', made)) }
}
