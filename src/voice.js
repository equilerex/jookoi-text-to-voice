// Loads a voice from voices/<name>/voice.json. Every voice is its own character, nothing is shared between them.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { voicesFolder } from './paths.js'

const USUAL_TAKES = 1 // more are only made when none is good, see narrate.js
const EFFECTS = ['flat-notes']
const SETTINGS = ['reference', 'description', 'passage', 'passageEffect', 'lowestMatch', 'takes']

export function listVoices(parent = voicesFolder) {
  if (!existsSync(parent)) return []
  return readdirSync(parent).filter((name) => existsSync(join(parent, name, 'voice.json')))
}

// A voice from the repository is only a character until somebody records it.
export function hasRecording(name, parent = voicesFolder) {
  let reference = 'reference.wav'
  try { reference = JSON.parse(readFileSync(join(parent, name, 'voice.json'), 'utf8')).reference ?? reference } catch {} // loadVoice reports a broken file
  return existsSync(join(parent, name, reference))
}

const asSentence = (text) => `${text[0].toUpperCase()}${text.slice(1).replace(/\.$/, '')}.`

export function loadVoice(name, parent = voicesFolder) {
  const folder = join(parent, name)
  const file = join(folder, 'voice.json')
  const wrong = (message) => { throw new Error(`voices/${name}/voice.json: ${message}`) }
  if (!existsSync(file)) throw new Error(`No voice "${name}". Available: ${listVoices(parent).join(', ') || 'none'}`)
  let own
  try { own = JSON.parse(readFileSync(file, 'utf8')) } catch (error) { wrong(`could not be read, ${error.message}`) }
  const unknown = Object.keys(own).filter((key) => !SETTINGS.includes(key))
  if (unknown.length) wrong(`unknown setting ${unknown.join(', ')}. Known: ${SETTINGS.join(', ')}`)

  const { reference = 'reference.wav', description, passageEffect, lowestMatch, takes = USUAL_TAKES } = own
  if (!Number.isInteger(takes) || takes < 1) wrong('"takes" must be a whole number, 1 or more')
  if (lowestMatch !== undefined && !(lowestMatch > 0 && lowestMatch < 1)) wrong('"lowestMatch" must be a number between 0 and 1')
  if (passageEffect && !EFFECTS.includes(passageEffect)) wrong(`unknown passageEffect "${passageEffect}". Use ${EFFECTS.join(' or ')}`)
  // Who speaks and at what pace, added to the scene of every script.
  const passage = { character: asSentence(description ?? 'natural and expressive'), pace: '', ...own.passage }
  if (![passage.character, passage.pace].every((value) => typeof value === 'string')) wrong('"passage" needs "character" and "pace" as text')

  const referencePath = join(folder, reference)
  if (!existsSync(referencePath)) throw new Error(`voices/${name}/${reference} does not exist. Create it with: npm run voice:make ${name} <recording.wav>`)
  return { name, reference, referencePath, description, passage, passageEffect, lowestMatch, takes, clip: chosenClip(name, folder) }
}

// The clip the voice carries on from, in voices/<name>/clip.json: { file, says }. Without one the reference is used.
// It is not in voice.json, because it belongs to a recording, and recordings are not in git.
function chosenClip(name, folder) {
  const settings = join(folder, 'clip.json')
  if (!existsSync(settings)) return undefined
  const wrong = (message) => { throw new Error(`voices/${name}/clip.json: ${message}`) }
  let clip
  try { clip = JSON.parse(readFileSync(settings, 'utf8')) } catch (error) { wrong(`could not be read, ${error.message}`) }
  if (!clip.file || !clip.says) wrong('needs "file" and "says", the exact words of that clip')
  const path = join(folder, clip.file)
  if (!existsSync(path)) wrong(`the clip ${clip.file} does not exist`)
  return { path, says: clip.says }
}
