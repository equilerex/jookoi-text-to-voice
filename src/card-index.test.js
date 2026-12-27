import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { clipsByScript, scriptKey, writeCardIndex } from './card-index.js'

const hash = (sound) => createHash('sha256').update(sound).digest('hex')

function setUp(t) {
  const root = mkdtempSync(join(tmpdir(), 'card-index-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const folder = join(root, 'audio')
  const put = (file, content) => { mkdirSync(dirname(join(folder, file)), { recursive: true }); writeFileSync(join(folder, file), content) }
  put('types/04_groups/default/Kettle.wav', 'kettle')
  put('types/04_groups/evening/Precious.wav', 'precious')
  put('types/04_groups/evening/config.json', '{"prepend":true,"startTime":"23:00","endTime":"05:59"}')
  put('easter-egg/SECRET_BUTTON/new-year/Kettle.wav', 'kettle')
  const entry = (name, sound, file, made = 1000) => ({ name, hash: hash(sound), file, made, track: `D:/out/${name}.wav` })
  const facts = {
    folder,
    folders: { Groups: 'types/04_groups/default' },
    log: [entry('1. Kettle', 'kettle', 'types/04_groups/default/Kettle.wav'), entry('Precious', 'precious', 'types/04_groups/evening/Precious.wav'), entry('Gone', 'gone', 'types/04_groups/default/Gone.wav')],
    scripts: [{ name: '1. Kettle', title: 'Kettle', group: 'Groups', voice: 'david', document: 'Main' }],
    spoken: [{ name: '1. Kettle', voice: 'david', track: '1. Kettle.wav', text: 'It boils.', direction: 'Calm' }],
    events: [{ id: 'summer', name: 'Summer', hashes: new Set([hash('gone'), hash('kettle')]) }, { id: 'winter', name: 'Winter', hashes: new Set(), isCard: true }],
    trackName: (file) => file.replace('D:/out/', ''),
  }
  const file = join(root, 'index.json')
  return { folder, facts, index: () => writeCardIndex(file, facts) }
}
const clip = ({ clips }, name) => clips.find((one) => one.name === name)

test('a clip is listed with its script, every place and its events', (t) => {
  const found = clip(setUp(t).index(), '1. Kettle')
  assert.deepEqual([found.title, found.voice, found.document, found.text, found.events], ['Kettle', 'david', 'Main', 'It boils.', ['summer', 'winter']])
  assert.deepEqual(found.places.map(({ on, category, mode }) => [on, category, mode]), [['button', 'Groups', 'default'], ['easter egg', 'SECRET_BUTTON', 'new-year']].sort((a, b) => a[0] < b[0] ? 1 : -1))
})

test('a clip in a timed folder says when it plays', (t) => {
  const [place] = clip(setUp(t).index(), 'Precious').places
  assert.deepEqual([place.mode, place.when.startTime, place.when.endTime], ['evening', '23:00', '05:59'])
})

test('a clip that left the card stays in the list', (t) => {
  const gone = clip(setUp(t).index(), 'Gone')
  assert.deepEqual([gone.onCard, gone.lastPlace, gone.events], [false, 'types/04_groups/default/Gone.wav', ['summer']])
})

test('a moved and renamed clip is still the same clip, and a strange one is reported', (t) => {
  const { folder, index } = setUp(t)
  index()
  renameSync(join(folder, 'types/04_groups/evening/Precious.wav'), join(folder, 'types/04_groups/default/Ring.wav'))
  writeFileSync(join(folder, 'types/04_groups/default/Strange.wav'), 'strange')
  const after = index()
  assert.deepEqual(clip(after, 'Precious').places.map(({ file }) => file), ['types/04_groups/default/Ring.wav'])
  assert.deepEqual(after.unknown, ['types/04_groups/default/Strange.wav'])
})

test('the newest clip of a script that is still on the card counts as its track', () => {
  const folder = mkdtempSync(join(tmpdir(), 'card-clips-'))
  try {
    writeFileSync(join(folder, 'old.wav'), ''); writeFileSync(join(folder, 'new.wav'), '')
    const clip = (file, day, more = {}) => ({ document: 'Doc', name: 'Pot', voice: 'david', direction: '', text: file, made: `2026-12-${day}T00:00:00.000Z`, places: file ? [{ file }] : [], ...more })
    writeFileSync(join(folder, 'index.json'), JSON.stringify({ clips: [clip('new.wav', 20), clip('old.wav', 10), clip('gone.wav', 25), clip('', 26), clip('old.wav', 10, { voice: 'yoda' })] }))
    const found = clipsByScript(join(folder, 'index.json'), folder)
    assert.equal(found.get(scriptKey({ document: 'Doc', name: 'Pot', voice: 'david' })).file, 'new.wav')
    assert.equal(found.get(scriptKey({ document: 'Doc', name: 'Pot', voice: 'yoda' })).file, 'old.wav')
    assert.equal(clipsByScript(join(folder, 'no.json'), folder).size, 0)
  } finally { rmSync(folder, { recursive: true, force: true }) }
})
