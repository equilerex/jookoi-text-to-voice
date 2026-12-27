// The pipeline: perform each script whole, check every take, keep the best one.
import { createHash } from 'node:crypto'
import { transcribeReference } from './engine.js'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { finishTrack, readWav, resample, writeWav } from './audio.js'
import { cardRate } from './card.js'
import { failuresOf, isGood, problemOf, saysTheScript, score, soundCheck, voiceMatch, wordErrors } from './checks.js'
import { speak, transcribe, transcribeInPieces, voiceprints } from './engine.js'
import { logFailures } from './failures.js'
import { flattenNotes } from './flat-notes.js'
import { fullDirection, readPassage, spokenWords } from './passage.js'
import { cardSettingsFile, outputFolder, referenceWordsFile, trackNameOfFile } from './paths.js'
import { announce, showProgress } from './progress.js'
import { readJson, writeSafely } from './safe-file.js'
import { measure } from './telemetry.js'
import { loadVoice } from './voice.js'

const MOST_TAKES = 3 // for a script that came out as silence or gibberish. Any other doubt goes to the user, see review.js
const FINISHED_AT_ONCE = 4
const WORTH_ANOTHER_LISTEN = 0.08 // share of words that differ

const hash = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 12)
const saveJson = (file, value) => writeSafely(file, JSON.stringify(value, null, 1))

// Good takes first, then by score.
export function rankTakes(takes) {
  const paces = takes.map(({ pace }) => pace).sort((a, b) => a - b)
  const usualPace = paces[Math.floor(paces.length / 2)]
  return [...takes].sort((a, b) => isGood(b) - isGood(a) || score(b, usualPace) - score(a, usualPace))
}

// The voice model needs the exact words of the clip. For a reference the listener writes them down once.
async function clipOf(voice, memory) {
  if (voice.clip) return voice.clip
  const key = hash(readFileSync(voice.referencePath, 'base64'))
  const known = readJson(referenceWordsFile, {})
  let says = memory.referenceWords?.key === key ? memory.referenceWords.says : known[key]
  if (!says) {
    says = await transcribeReference(voice.referencePath, key)
    saveJson(referenceWordsFile, { ...known, [key]: says })
  }
  return { path: voice.referencePath, says }
}

const keyOf = (text, direction, clip) => hash(text, direction, clip.says, readFileSync(clip.path, 'base64'))

// The checked takes in this folder that were made from this very text, direction and voice.
function takesFrom(source, voiceName, folder) {
  const memory = readJson(join(folder, 'memory.json'), {})
  const voice = loadVoice(voiceName)
  const { direction, text } = readPassage(source)
  const says = readJson(referenceWordsFile, {})[hash(readFileSync(voice.referencePath, 'base64'))]
  if (!voice.clip && !says) return []
  const key = keyOf(text, fullDirection(direction, voice.passage), voice.clip ?? { path: voice.referencePath, says })
  return Object.entries(memory.takes?.[key] ?? {}).map(([number, checks]) => ({ ...checks, number: Number(number), old: Number(number) <= (memory.offsets?.[key] ?? 0), lowestMatch: voice.lowestMatch }))
}
export const madeFrom = (...script) => takesFrom(...script).length > 0

// What is doubtful about the track that was made from these takes. Undefined when it is good, or was made from another text.
export function doubtAbout(...script) {
  const takes = takesFrom(...script).filter(({ old }) => !old)
  return takes.length ? problemOf(rankTakes(takes)[0]) : undefined
}

// The takes stay on disk but are never used again. The next track gets new ones.
export function rejectTakes(folder) {
  const file = join(folder, 'memory.json')
  const memory = readJson(file, {})
  if (!memory.takes) return
  memory.offsets = { ...memory.offsets, ...Object.fromEntries(Object.entries(memory.takes).map(([key, checked]) => [key, Math.max(0, ...Object.keys(checked).map(Number))])) }
  saveJson(file, memory)
}

// script: { source, voice, trackFile, folder, takes, again }. folder holds its takes and memory.json, which knows what was checked.
// A take is found again by a key made of everything that shapes it.
// again: new takes are made. They are counted from an offset, the earlier ones stay on disk but no longer take part.
async function prepare({ source, voice: voiceName, trackFile, folder, takes: wantedTakes, again }) {
  const voice = loadVoice(voiceName)
  const takes = wantedTakes ?? voice.takes
  const memoryFile = join(folder, 'memory.json')
  mkdirSync(join(folder, 'parts'), { recursive: true })
  const memory = { takes: {}, offsets: {}, ...readJson(memoryFile, {}) }
  const save = () => saveJson(memoryFile, memory)

  const { direction: scene, text } = readPassage(source)
  const direction = fullDirection(scene, voice.passage)
  const clip = await clipOf(voice, memory)
  const key = keyOf(text, direction, clip)
  const checked = memory.takes[key] ??= {}
  if (again) {
    memory.offsets[key] = Math.max(0, ...Object.keys(checked).map(Number))
    save()
  }
  const offset = memory.offsets[key] ?? 0
  const extraTakes = Math.max(MOST_TAKES, 2 * takes) - takes
  const fileOf = (number) => join(folder, 'parts', `${key}-${number}.wav`)
  const finished = () => Object.entries(checked).filter(([number]) => number > offset && existsSync(fileOf(number)))
    .map(([number, checks]) => ({ ...checks, file: fileOf(number), lowestMatch: voice.lowestMatch }))

  return {
    voice, extraTakes, trackFile, text, folder, save,
    best: () => rankTakes(finished())[0],
    remember: (number, checks) => { checked[number] = checks },
    // Why the takes so far cannot be used at all. Undefined when one can.
    unusable: () => { const takes = finished(); return takes.some(saysTheScript) ? undefined : takes.at(-1) && problemOf(takes.at(-1)) },
    // Round 0 holds the usual takes. Each later round is one more, for a script that came out as silence or gibberish.
    jobsOf(round) {
      const wanted = round === 0 ? Array.from({ length: takes }, (_, index) => index + 1) : round <= extraTakes && !finished().some(saysTheScript) ? [takes + round] : []
      return wanted.map((take) => take + offset).filter((number) => !checked[number] || !existsSync(fileOf(number)))
        .map((number) => ({ number, text, clip, direction, seed: number, file: fileOf(number) }))
    },
  }
}

// Makes and checks the missing takes of several scripts together, so each model loads once per round.
async function makeTakes(stories) {
  for (let round = 0; round <= Math.max(...stories.map(({ extraTakes }) => extraTakes)); round++) {
    const waiting = stories.flatMap((story) => story.jobsOf(round).map((job) => ({ ...job, story })))
    if (!waiting.length) continue
    const jobs = waiting.filter(({ file }) => !existsSync(file)) // takes recorded before a stop are only checked
    if (jobs.length) await record(round ? `Trying again, ${jobs.length} could not be used. ${[...new Set(jobs.map(({ story }) => story.unusable()))].filter(Boolean).join('. ').slice(0, 160)}` : `Recording ${jobs.length} ${jobs.length > 1 ? 'takes' : 'take'}`, jobs)

    announce(`Checking ${waiting.length} ${waiting.length > 1 ? 'takes' : 'take'}`)
    const files = waiting.map(({ file }) => file)
    const counted = (action) => async () => Object.assign(await action(), { telemetry: { takes: files.length } })
    const references = [...new Set(waiting.map(({ story }) => story.voice.referencePath))]
    const heard = await measure('word check', counted(() => transcribe(files)))
    await measure('second listen', () => listenAgain(waiting, heard))
    const prints = await measure('voice check', counted(() => voiceprints([...references, ...files])))
    await measure('sound check', async () => waiting.forEach(({ story, number, text, file }, index) => {
      const checks = {
        errors: wordErrors(spokenWords(text), heard[index]), heard: heard[index],
        match: voiceMatch(prints[references.indexOf(story.voice.referencePath)], prints[references.length + index]), ...soundCheck(file, text),
      }
      story.remember(number, checks)
      logFailures(failuresOf({ ...checks, lowestMatch: story.voice.lowestMatch })
        .map((failure) => ({ kind: 'take', script: trackNameOfFile(story.folder), voice: story.voice.name, take: number, ...failure, file: relative(outputFolder, file).replaceAll('\\', '/') })))
    }))
    new Set(waiting.map(({ story }) => story)).forEach((story) => story.save())
  }
}

// A take that seems to miss words is heard once more, in short pieces. The better hearing counts.
async function listenAgain(waiting, heard) {
  const doubtful = waiting.map((job, index) => ({ ...job, index, errors: wordErrors(spokenWords(job.text), heard[index]) })).filter(({ errors }) => errors > WORTH_ANOTHER_LISTEN)
  if (!doubtful.length) return
  const again = await transcribeInPieces(doubtful.map(({ file }) => file))
  doubtful.forEach(({ index, text, errors }, place) => { if (wordErrors(spokenWords(text), again[place]) < errors) heard[index] = again[place] })
}

async function record(label, jobs) {
  const progress = showProgress(label, jobs.length)
  const started = Date.now()
  let firstTake
  try {
    await measure('voice', async () => {
      await speak(jobs, () => { firstTake ??= (Date.now() - started) / 1000; progress.advance() })
      const audioSeconds = jobs.reduce((sum, { file }) => { const { samples, rate } = readWav(file); return sum + samples.length / rate }, 0)
      return { telemetry: { takes: jobs.length, firstTake, audioSeconds } }
    })
  } finally { progress.end() }
}

// The checks before this heard the human voice, which is the one that has to be right. The effect comes last.
async function finish({ voice, trackFile, best, save }) {
  const take = best()
  const track = finishTrack(readWav(take.file))
  mkdirSync(dirname(trackFile), { recursive: true })
  const finished = voice.passageEffect ? await measure('machine effect', () => flattenNotes(track)) : track
  // Saved at the rate of the card, so a track also plays right when someone copies it by hand. The takes keep the engine's rate.
  writeWav(trackFile, resample(finished, cardRate(cardSettingsFile) ?? finished.rate))
  save()
  return { seconds: track.samples.length / track.rate, problem: problemOf(take) }
}

// onDone(index, { seconds, problem }) or onError(index, error) is called once for each script.
// Returns when the graphics card is free. The tracks are finished on the processor meanwhile, finishing resolves after the last one.
export async function narrateTogether(scripts, { onDone, onError }) {
  const attempt = async (index, action) => { try { return await action() } catch (error) { onError(index, error) } }
  const stories = []
  for (const [index, script] of scripts.entries()) {
    const story = await attempt(index, () => prepare(script))
    if (story) stories.push({ index, story })
  }
  if (!stories.length) return { finishing: Promise.resolve() }
  let recorded = stories
  try { await makeTakes(stories.map(({ story }) => story)) } catch (error) {
    recorded = []
    if (stories.length > 1) console.error(`The group failed, trying its scripts one at a time. ${error.message}`)
    for (const one of stories) await attempt(one.index, async () => { await makeTakes([one.story]); recorded.push(one) })
  }
  const left = [...recorded]
  const finishSome = async () => {
    for (let one = left.shift(); one; one = left.shift()) {
      const { index, story } = one
      await attempt(index, async () => onDone(index, await finish(story)))
    }
  }
  return { finishing: Promise.all(Array.from({ length: FINISHED_AT_ONCE }, finishSome)) }
}
