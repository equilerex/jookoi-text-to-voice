import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeDocuments, groupByCardFolder, findVariants, freeName, summarizeRun } from '../app/scripts.js'

const script = (name, tracks = [], more = {}) => ({ name, title: name, asked: 'David', voice: 'david', tracks, ...more })
const states = (scripts, options = {}) => describeDocuments([{ document: 'Doc', scripts }], options)[0].scripts.map(({ state }) => state)
const inRun = (name, state, more = {}) => ({ document: 'Doc', name, voice: 'david', state, ...more })

test('a script is made, older or missing in its own voice', () => {
  const scripts = [script('a', [{ voice: 'david' }]), script('b', [{ voice: 'david', change: 'words' }]), script('c', [{ voice: 'steve' }]), script('d', [{ voice: 'david', change: 'direction' }])]
  assert.deepEqual(states(scripts), ['done', 'older', 'none', 'done'])
})

test('a script is missing in its own voice only, and never without one', () => {
  const scripts = [script('a', [{ voice: 'david' }]), script('b', [{ voice: 'yoda' }]), script('c', [], { asked: 'Nobody', voice: '' })]
  const found = describeDocuments([{ document: 'Doc', scripts }], {})[0]
  assert.deepEqual(found.scripts.map(({ missing }) => missing), [false, true, false])
  assert.equal(found.recorded, 1)
})

test('the run, a failure and a doubt show before what is on disk', () => {
  const scripts = [script('a', [{ voice: 'david' }]), script('b'), script('c'), script('d', [{ voice: 'david' }]), script('e', [], { cutOff: 'and then' })]
  const items = [inRun('a', 'making'), inRun('b', 'failed', { error: 'no' }), inRun('c', 'done', { track: { file: 'c.wav', made: 5 } })]
  const review = [{ document: 'Doc', name: 'd', problem: 'odd' }]
  assert.deepEqual(states(scripts, { items, review, running: true }), ['making', 'failed', 'done', 'review', 'cutOff'])
  // A track finished before the list was read, and not in it, was deleted.
  assert.equal(states(scripts, { items, review, running: true, readAt: 9 })[2], 'none')
  // After the run only the list on disk counts: a track that was thrown away does not come back.
  assert.deepEqual(states(scripts, { items, review }), ['done', 'failed', 'none', 'review', 'cutOff'])
})

test('a run is summed up, and nothing is said without one', () => {
  const items = Object.fromEntries(['done', 'done', 'failed', 'waiting', 'making'].map((state, id) => [id, { id, state }]))
  const run = summarizeRun({ state: 'running', started: 0, label: 'Recording', done: 1, total: 4, items }, 100_000)
  assert.equal(run.summary, '2 of 5 made, 1 failed, about 2 min left')
  assert.deepEqual([run.items[0].state, run.finished, run.time, run.step], ['making', 3, '1:40', 'Recording, 1 of 4'])
  assert.equal(summarizeRun({ state: 'idle' }, 0), null)
})

test('a copy gets the next free name', () => {
  const documents = [{ scripts: [script('The Kettle'), script('the kettle v2')] }]
  assert.equal(freeName('The Kettle', documents), 'The Kettle v3')
  assert.equal(freeName('The Kettle v2', documents), 'The Kettle v3')
})

test('recordings of the same text are variants, the same title with another text is not', () => {
  const recording = (document, made, voice = 'david') => ({ document, voice, made, file: `${document} ${voice}.wav` })
  const versions = [recording('Main', 1), recording('Main-regen', 2), recording('Hal', 3)]
  const one = (document, text) => ({ document, scripts: [{ document, name: 'Kettle', title: 'Kettle', voice: 'david', text, versions }] })
  const found = findVariants([one('Main', 'It  boils.'), one('Main-regen', 'It boils.'), one('Hal', 'Open the door.')])
  assert.equal(found.length, 1)
  assert.deepEqual(found[0].recordings.map(({ document }) => document), ['Main-regen', 'Main'])
})

test('scripts are grouped by their folder on the card: buttons in order, then easter eggs, then the rest', () => {
  const script = (name, group, folder, file) => ({ name, group, card: folder && { folder, file } })
  const groups = groupByCardFolder([
    script('a', 'loose'), script('b', 'SOS_MORSE', 'easter-egg/SOS_MORSE'), script('c', 'Costumes', 'types/10_costume_party/default'),
    script('d', 'Groups', 'types/04_groups/default'), script('e', 'CHAOS_BURST', 'easter-egg/CHAOS_BURST'), script('f', 'Groups after New Year', 'types/04_groups/new-year'),
    script('g', 'Groups', 'types/04_groups/default', 'types/02_plainClothes/default/g.wav'),
  ])
  assert.deepEqual(groups.map(({ name, members }) => [name, members.map((member) => member.name).join('')]),
    [['02_plainClothes', 'g'], ['04_groups', 'df'], ['10_costume_party', 'c'], ['CHAOS_BURST', 'e'], ['SOS_MORSE', 'b'], ['loose', 'a']])
  assert.deepEqual(groups[1].groups, ['Groups', 'Groups after New Year'])
})
