import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { writeWav } from './audio.js'
import { cardPlaces, clipName, copyToCard, folderFor, planCard, sameSound } from './card.js'

const root = mkdtempSync(join(tmpdir(), 'card-test-'))
after(() => rmSync(root, { recursive: true, force: true }))

const tone = (step, rate = 24000) => ({ rate, samples: Float32Array.from({ length: rate / 2 }, (_, i) => 0.3 * Math.sin(i / step)) })
function save(path, audio, day) {
  mkdirSync(dirname(path), { recursive: true })
  writeWav(path, audio)
  utimesSync(path, new Date(2026, 0, day), new Date(2026, 0, day))
}

function setUp(name) {
  const base = join(root, name)
  const settings = { folder: join(base, 'card'), rate: 22050, folders: { Groups: 'types/groups' } }
  mkdirSync(settings.folder, { recursive: true })
  const script = { name: '7. The Kettle', group: 'Groups', trackFile: join(base, 'new.wav') }
  const old = join(base, 'old.wav')
  const logFile = join(base, 'log.jsonl')
  const plan = () => planCard([script], settings, { earlierTracks: () => [old], logFile })
  return { settings, script, old, logFile, plan, target: join(settings.folder, 'types/groups/The Kettle.wav'), copy: () => copyToCard(plan(), settings, logFile) }
}

test('a track arrives as 22050 Hz mono 16-bit, once', () => {
  const { script, plan, copy, target } = setUp('new')
  assert.equal(plan()[0].state, 'not made')
  save(script.trackFile, tone(9), 2)
  assert.equal(plan()[0].state, 'new')
  copy()
  const header = readFileSync(target)
  assert.deepEqual([header.readUInt16LE(20), header.readUInt16LE(22), header.readUInt32LE(24), header.readUInt16LE(34)], [1, 1, 22050, 16])
  assert.equal(plan()[0].state, 'on card')
})

test('another clip with the same name is left alone', () => {
  const { script, copy, target } = setUp('clash')
  save(target, tone(20, 22050), 1)
  const before = readFileSync(target)
  save(script.trackFile, tone(9), 2)
  copy()
  assert.deepEqual(readFileSync(target), before)
  assert.ok(existsSync(target.replace('.wav', ' (2).wav')))
})

test('an older version is replaced where it lies and kept aside, also after new takes', () => {
  const { settings, script, old, copy, plan, target } = setUp('replace')
  save(old, tone(20), 1)
  const moved = join(settings.folder, 'sorted by hand/Kettle.wav')
  save(moved, planCard([{ ...script, trackFile: old }], settings, { logFile: 'none' })[0].audio, 1)
  assert.equal(plan()[0].state, 'not made, old on card')
  const first = readFileSync(moved)
  save(script.trackFile, tone(9), 2)
  copy()
  assert.ok(!existsSync(target))
  assert.deepEqual(readFileSync(join(settings.folder, '../replaced/sorted by hand/Kettle.wav')), first)
  save(script.trackFile, tone(12), 3)
  assert.equal(plan()[0].state, 'replace')
  copy()
  assert.ok(existsSync(join(settings.folder, '../replaced/sorted by hand/Kettle (2).wav')))
  assert.equal(plan()[0].state, 'on card')
})

test('a clip of a renamed script is left alone when another script gets the old name', () => {
  const { settings, script, logFile, target } = setUp('renamed')
  const plan = (one) => planCard([one], settings, { logFile })
  save(script.trackFile, tone(20), 1)
  copyToCard(plan(script), settings, logFile)
  const [entry] = readFileSync(logFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  appendFileSync(logFile, `${JSON.stringify({ ...entry, name: 'Another name' })}\n`)
  save(script.trackFile, tone(9), 2)
  assert.equal(plan(script)[0].state, 'new')
  assert.notEqual(plan(script)[0].targets[0], target)
})

test('a copied clip is found by the log, also after it was moved and its track was made again', () => {
  const { settings, script, logFile, target } = setUp('moved')
  const plan = () => planCard([script], settings, { logFile })
  save(script.trackFile, tone(20), 1)
  assert.deepEqual(copyToCard(plan(), settings, logFile), [{ name: script.name, file: 'types/groups/The Kettle.wav', replaced: false }])
  assert.equal(cardPlaces(logFile, settings.folder).get(script.name)[0].file, 'types/groups/The Kettle.wav')
  const moved = join(settings.folder, 'The Kettle.wav')
  renameSync(target, moved)
  save(script.trackFile, tone(9), 2)
  assert.deepEqual(plan().map(({ state, targets }) => [state, targets]), [['replace', [moved]]])
})

test('a clip is named after the title, without number and category', () => {
  const names = [['6. Creatures — The Fireworks', 'Creatures'], ['5.2 — The Age of the Collar', 'Naughty'], ['1. Dreamers — The First Offering', 'other'], ['The bell drop', 'other'], ['3. Groups — The Great Exchange', 'Groups after New Year']]
  assert.deepEqual(names.map(([name, group]) => clipName(name, group)), ['The Fireworks.wav', 'The Age of the Collar.wav', 'Dreamers - The First Offering.wav', 'The bell drop.wav', 'The Great Exchange.wav'])
})

test('a voice with its own button goes there, but not with its easter eggs', () => {
  const settings = { folders: { Groups: 'types/groups', Mystery: 'easter-egg/SECRET_BUTTON' }, voices: { glados: 'types/animals/glados' } }
  const folder = (group, voice) => folderFor({ group, voice }, settings)
  assert.deepEqual([folder('Groups', 'glados'), folder('Groups', 'david'), folder('Mystery', 'glados'), folder('Unknown', 'glados')], ['types/animals/glados', 'types/groups', 'easter-egg/SECRET_BUTTON', undefined])
})

test('a voice for the evening goes beside default, but not with its easter eggs or dated scripts', () => {
  const settings = { folders: { Groups: 'types/groups/default', 'Groups after New Year': 'types/groups/new-year', Mystery: 'easter-egg/SECRET_BUTTON' }, addOns: { gollum: 'evening' } }
  const folder = (group, voice) => folderFor({ group, voice }, settings)
  assert.deepEqual([folder('Groups', 'gollum'), folder('Groups', 'david'), folder('Groups after New Year', 'gollum'), folder('Mystery', 'gollum')], ['types/groups/evening', 'types/groups/default', 'types/groups/new-year', 'easter-egg/SECRET_BUTTON'])
})

test('an old track never replaces a newer one', () => {
  const { script, old, copy, settings, logFile } = setUp('newer')
  save(old, tone(20), 1)
  save(script.trackFile, tone(9), 2)
  copy()
  assert.equal(planCard([{ ...script, trackFile: old }], settings, { earlierTracks: () => [script.trackFile], logFile })[0].state, 'newer on card')
})

test('a group without a card folder is reported', () => {
  const { script, settings, logFile } = setUp('nowhere')
  save(script.trackFile, tone(9), 2)
  assert.equal(planCard([{ ...script, group: 'Mystery' }], settings, { logFile })[0].state, 'no folder')
})

test('the same length alone is not the same sound', () => {
  assert.ok(sameSound(tone(9), tone(9)) && !sameSound(tone(9), tone(20)) && !sameSound(tone(9), tone(9, 22050)))
})
