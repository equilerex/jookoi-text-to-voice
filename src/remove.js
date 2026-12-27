// What the user throws out on the page: recordings of a text that has several, or whole scripts with their audio.
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { isRegen } from '../app/config.js'
import { withoutScript } from './document.js'
import { fold, planFold } from './fold.js'
import { forgetTracks } from './generated.js'
import { deleteAudio, documentFile, listDocuments, ownVoice, recordMissing, scriptsOf, takeOffCard, throwAwayTrack, trackNameOf, updateCard } from './library.js'
import { readPassage } from './passage.js'
import { generatedFile, narrationsFolder, trackNameOfFile, workFolder } from './paths.js'
import { review, reviewId } from './review.js'
import { writeSafely } from './safe-file.js'
import { SINGLE_RUNS } from './single.js'

const oneLine = (text) => text.replace(/\s+/g, ' ').trim()
const wordsOf = ({ source }) => { try { return oneLine(readPassage(source).text) } catch { return oneLine(source) } } // a broken text can still be deleted
const allScripts = () => listDocuments().flatMap((document) => scriptsOf(document).map((script) => ({ ...script, document })))
const says = (script) => JSON.stringify([readPassage(script.source).direction, wordsOf(script), ownVoice(script.source)])

// The document without these scripts, empty when none is left.
function textWithout(document, names) {
  const left = scriptsOf(document).filter(({ name }) => !names.includes(name)).length
  if (!left) return ''
  const after = names.reduce(withoutScript, readFileSync(documentFile(document), 'utf8'))
  // A document with one title is read as a story named after the file, and its track would be lost.
  if (left === 1 && document !== SINGLE_RUNS && !isRegen(document)) throw new Error(`Only one script would be left in ${document}. Move that one to another document first, or delete it too`)
  return after
}

// Takes scripts out of their documents. Each document as it was is kept in narrations/.before-cleanup/.
function closeScripts(document, names) {
  const file = documentFile(document)
  const after = textWithout(document, names)
  const backups = join(narrationsFolder, '.before-cleanup')
  mkdirSync(backups, { recursive: true })
  copyFileSync(file, join(backups, `${document} ${new Date().toISOString().slice(0, 23).replace(/[:.]/g, '-')}.md`))
  if (after) return writeSafely(file, after)
  rmSync(file)
  rmSync(join(workFolder, document), { recursive: true, force: true, maxRetries: 5 })
}

// picks: [{ keep, drop }]. Each recording is { document, name, voice }. keep can be left out, then only the dropped ones go.
// Everything is checked before anything is touched. Returns the tracks that stay, for the card.
export function pickRecordings(picks, isBusy = () => false) {
  if (!Array.isArray(picks) || !picks.length) throw new Error('Pick at least one recording')
  const all = allScripts()
  const find = ({ document, name }) => {
    const script = all.find((one) => one.document === document && one.name === name)
    if (!script) throw new Error(`"${name}" is not in narrations/${document}.md any more. Reload the page`)
    return script
  }
  const plans = picks.map(({ keep, drop = [] }) => {
    const recordings = [...drop, ...(keep ? [keep] : [])]
    for (const recording of recordings) if (isBusy(recording)) throw new Error(`"${recording.name}" is in the run that is going. Try again when it is made`)
    const [script, ...others] = recordings.map(find)
    if (!script) throw new Error('Pick at least one recording')
    if (others.some((other) => other.name !== script.name || wordsOf(other) !== wordsOf(script))) throw new Error(`The recordings of "${script.title}" do not have the same text`)
    if (keep && drop.some((recording) => reviewId(recording) === reviewId(keep))) throw new Error('A recording cannot be kept and deleted')
    const homes = all.filter((other) => !isRegen(other.document) && other.name === script.name && wordsOf(other) === wordsOf(script))
    const [move] = keep && isRegen(keep.document) && homes.length ? planFold([find(keep)], homes, (a, b) => says(a) === says(b)) : []
    const closed = homes.length ? recordings.filter((recording) => isRegen(recording.document) && (recording === keep ? move : recording.voice === ownVoice(find(recording).source))) : []
    return { keep, drop, move, closed }
  })

  // A regen script that is decided on leaves its document, otherwise it would be made again.
  const closed = Map.groupBy(plans.flatMap((plan) => plan.closed), ({ document }) => document)
  const namesOf = (recordings) => [...new Set(recordings.map(({ name }) => name))]
  for (const [document, recordings] of closed) textWithout(document, namesOf(recordings)) // throws when it cannot be done

  recordMissing()
  const dropped = plans.flatMap(({ drop }) => drop).map(trackNameOf)
  for (const { drop } of plans) drop.forEach(throwAwayTrack)
  forgetTracks(generatedFile, dropped)
  for (const { move } of plans) {
    if (move) fold([move], generatedFile, trackNameOfFile)
  }
  for (const [document, recordings] of closed) closeScripts(document, namesOf(recordings))

  review.remove(plans.flatMap(({ keep, drop, move }) => [...drop, ...(move ? [keep] : [])]).map(reviewId))
  const kept = plans.filter(({ keep }) => keep).map(({ keep, move }) => ({ ...keep, document: move ? move.to.document : keep.document }))
  review.keep(kept.map(reviewId))
  return kept
}

// The card gets what the user picked, also when it is the older one.
export const putOnCard = (kept) => { if (kept.length) updateCard(kept, { chosen: true }) }

// scripts: [{ document, name }]. The text leaves its document and every file made for it is deleted.
// A remade copy of the same text in a regen document goes too, otherwise that one could never be folded. Returns what is gone.
export function deleteScripts(scripts, isBusy = () => false) {
  if (!Array.isArray(scripts) || !scripts.length) throw new Error('Select at least one script')
  const all = allScripts()
  const asked = scripts.map(({ document, name }) => {
    const script = all.find((one) => one.document === document && one.name === name)
    if (!script) throw new Error(`"${name}" is not in narrations/${document}.md any more. Reload the page`)
    return script
  })
  const copies = asked.filter(({ document }) => !isRegen(document)).flatMap((script) => all.filter((other) => isRegen(other.document) && other.name === script.name && wordsOf(other) === wordsOf(script)))
  const gone = [...new Set([...asked, ...copies])]
  for (const script of gone) if (isBusy(script)) throw new Error(`"${script.title}" is in the run that is going. Try again when it is made`)
  const perDocument = [...Map.groupBy(gone, ({ document }) => document)].map(([document, list]) => [document, list.map(({ name }) => name)])
  for (const [document, names] of perDocument) textWithout(document, names) // throws when it cannot be done

  forgetTracks(generatedFile, gone.flatMap(deleteAudio))
  for (const [document, names] of perDocument) closeScripts(document, names)
  review.remove(review.open().filter((entry) => gone.some(({ document, name }) => entry.document === document && entry.name === name)).map(({ id }) => id))
  return gone
}
export const takeScriptsOffCard = (gone) => takeOffCard([...new Set(gone.map(({ name }) => name))])
