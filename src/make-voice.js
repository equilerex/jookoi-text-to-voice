// Turns a raw recording into a voice: removes music once, tries several sections, keeps the closest clone.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { backgroundDistance, readWav, resample, setSpeechLevel, speechSeconds, writeWav } from './audio.js'
import { averageVoiceprint, isGood, soundCheck, voiceMatch, wordErrors } from './checks.js'
import { isolateVoice, speak, transcribe, voiceprints } from './engine.js'
import { outputFolder, voicesFolder } from './paths.js'
import { fullDirection } from './passage.js'
import { loadVoice } from './voice.js'

export const REFERENCE_LEVEL_DB = -24 // a louder reference overdrives the voice model
export const REFERENCE_RATE = 16000 // the engine's own conversion is crude and adds artifacts
const SECTION_SECONDS = 18
const SECTIONS_TO_TRY = 4
const TEST_TEXT = 'Winter has settled over the northern forest, and for now, all is still. And yet, beneath the snow, something small and golden is stirring.'

// Finds the quietest point near a position, so a section does not start or end inside a word.
function quietPoint({ rate, samples }, seconds) {
  const size = Math.round(rate * 0.12)
  let best = { power: Infinity, at: 0 }
  for (let start = Math.max(0, Math.round((seconds - 1.5) * rate)); start < Math.min(samples.length - size, (seconds + 1.5) * rate); start += Math.round(size / 4)) {
    const power = samples.subarray(start, start + size).reduce((sum, sample) => sum + sample * sample, 0)
    if (power < best.power) best = { power, at: start + size / 2 }
  }
  return Math.round(best.at)
}

function findSections(audio) {
  const total = audio.samples.length / audio.rate
  if (total <= SECTION_SECONDS + 5) return [{ start: 0, end: total, ...audio }]
  const sections = []
  for (let start = 0; start + SECTION_SECONDS <= total; start += 5) {
    const [from, to] = [start === 0 ? 0 : quietPoint(audio, start), quietPoint(audio, start + SECTION_SECONDS)]
    const section = { rate: audio.rate, samples: audio.samples.slice(from, to), start: from / audio.rate, end: to / audio.rate }
    sections.push({ ...section, talking: speechSeconds(section) / (section.end - section.start) })
  }
  return sections.sort((a, b) => b.talking - a.talking).slice(0, SECTIONS_TO_TRY)
}

export async function makeVoice(name, recording) {
  const folder = join(voicesFolder, name)
  const source = [resolve(folder, recording), resolve(recording)].find(existsSync)
  if (!source) throw new Error(`${recording} was not found in voices/${name}/ or here`)
  const work = join(outputFolder, `voice-${name}`)
  mkdirSync(work, { recursive: true })
  mkdirSync(folder, { recursive: true })

  const raw = readWav(source)
  console.log(`Recording: ${(raw.samples.length / raw.rate).toFixed(0)} s, background ${backgroundDistance(raw).toFixed(0)} dB below the voice`)
  const wide = join(work, 'recording-44k.wav')
  const cleanFile = join(work, `clean-${basename(source, extname(source))}.wav`) // one per recording
  if (!existsSync(cleanFile) || statSync(cleanFile).mtimeMs < statSync(source).mtimeMs) {
    writeWav(wide, resample(raw, 44100))
    await isolateVoice(wide, cleanFile)
  }
  const clean = readWav(cleanFile)
  console.log(`Cleaned: background ${backgroundDistance(clean).toFixed(0)} dB below the voice`)

  await chooseReference(name, folder, work, clean)
}

// A clip.json that names the reference holds the words of the recording that was just replaced.
function retireClip(folder, reference) {
  const file = join(folder, 'clip.json')
  if (!existsSync(file) || JSON.parse(readFileSync(file, 'utf8')).file !== reference) return
  renameSync(file, join(folder, `clip before ${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`))
  console.log('clip.json described the earlier reference, so it was set aside')
}

async function chooseReference(name, folder, work, clean) {
  const settings = join(folder, 'voice.json')
  if (!existsSync(settings)) writeFileSync(settings, '{\n  "reference": "reference.wav"\n}\n')
  const cut = findSections(clean).map((section, index) => {
    const file = join(work, `section-${index + 1}.wav`)
    writeWav(file, setSpeechLevel(resample(section, REFERENCE_RATE), REFERENCE_LEVEL_DB))
    return { ...section, file, test: join(work, `section-${index + 1}-test.wav`) }
  })
  const isNew = !existsSync(join(folder, 'reference.wav'))
  if (isNew) writeWav(join(folder, 'reference.wav'), readWav(cut[0].file))
  const { referencePath, passage } = loadVoice(name)
  const spoken = await transcribe(cut.map(({ file }) => file))
  const sections = cut.map((section, index) => ({ ...section, says: spoken[index] })).filter(({ says }) => says)
  if (!sections.length) throw new Error('No words could be made out in the recording')
  await speak(sections.map(({ file, says, test }) => ({ text: TEST_TEXT, clip: { path: file, says }, direction: fullDirection('', passage), seed: 1, file: test })))
  const heard = await transcribe(sections.map(({ test }) => test))
  const prints = await voiceprints([...sections.map(({ test }) => test), ...sections.map(({ file }) => file)])
  const target = averageVoiceprint(prints.splice(sections.length))
  sections.forEach((section, index) => {
    section.errors = wordErrors(TEST_TEXT, heard[index])
    section.match = voiceMatch(target, prints[index])
    section.clipped = soundCheck(section.test, TEST_TEXT).clipped
    console.log(`Section ${section.start.toFixed(1)}-${section.end.toFixed(1)} s: voice match ${section.match.toFixed(2)}, word errors ${Math.round(section.errors * 100)}%`)
  })
  const usable = sections.filter(isGood)
  const best = (usable.length ? usable : sections).sort((a, b) => b.match - a.match)[0]
  const earlier = referencePath.replace(/\.wav$/i, ` before ${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.wav`)
  if (!isNew) renameSync(referencePath, earlier) // another recording never destroys the voice that was there
  writeWav(referencePath, readWav(best.file))
  retireClip(folder, basename(referencePath))
  console.log(`\nVoice "${name}" uses ${best.start.toFixed(1)}-${best.end.toFixed(1)} s of the recording`)
}
