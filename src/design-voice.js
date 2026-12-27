// Creates a new voice from a written description, without any recording.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWav, resample, setSpeechLevel, writeWav } from './audio.js'
import { score, soundCheck, wordErrors } from './checks.js'
import { design, transcribe } from './engine.js'
import { REFERENCE_LEVEL_DB, REFERENCE_RATE } from './make-voice.js'
import { outputFolder, voicesFolder } from './paths.js'
import { showProgress } from './progress.js'

const TRIES = 4
const TEST_TEXT = 'Good evening, and welcome. There is something I have been meaning to tell you. It is a small thing, really, but small things have a way of growing in the dark. So make yourself comfortable. We have plenty of time, and I would hate for you to miss the ending.'

export async function designVoice(name, description) {
  const folder = join(voicesFolder, name)
  const settingsFile = join(folder, 'voice.json')
  if (existsSync(settingsFile) && !JSON.parse(readFileSync(settingsFile, 'utf8')).description) throw new Error(`"${name}" is made from a recording. Choose another name, so it is not overwritten`)
  const work = join(outputFolder, `voice-${name}`)
  const firstSeed = Date.now() % 100_000 // another run gives other candidates
  const tries = Array.from({ length: TRIES }, (_, index) => ({ text: TEST_TEXT, description, seed: firstSeed + index, file: join(work, `try-${firstSeed + index}.wav`) }))
  const progress = showProgress('Trying voices', TRIES)
  try { await design(tries, () => progress.advance()) } finally { progress.end() }
  const heard = await transcribe(tries.map(({ file }) => file))
  const checked = tries.map((one, index) => ({ ...one, match: 1, errors: wordErrors(TEST_TEXT, heard[index]), ...soundCheck(one.file, TEST_TEXT) }))
  const usualPace = checked.map(({ pace }) => pace).sort((a, b) => a - b)[Math.floor(TRIES / 2)]
  const [best] = checked.sort((a, b) => score(b, usualPace) - score(a, usualPace))
  if (best.errors > 0.15) throw new Error('None of the tries spoke clearly. Describe the voice in simpler words and try again')

  mkdirSync(folder, { recursive: true })
  writeWav(join(folder, 'reference.wav'), setSpeechLevel(resample(readWav(best.file), REFERENCE_RATE), REFERENCE_LEVEL_DB))
  writeFileSync(settingsFile, `${JSON.stringify({ reference: 'reference.wav', description }, null, 2)}\n`)
}
