import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { after, test } from 'node:test'
import { fold, planFold } from './fold.js'
import { readGenerated, recordGenerated } from './generated.js'

const root = mkdtempSync(join(tmpdir(), 'fold-test-'))
after(() => rmSync(root, { recursive: true, force: true }))
const save = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }
const script = (document, name, text) => ({ name, title: name, text, folder: join(root, document, 'takes', name), trackFile: join(root, document, `${name}.wav`) })
const sameText = (a, b) => a.text === b.text
const nameOf = (file) => relative(root, file)

test('the new track, takes and text replace the old ones, other voices and other scripts stay', () => {
  const [fresh, old, other] = [script('regen', '1. Kettle', 'new'), script('main', '1. Kettle', 'new'), script('main', '2. Pot', 'pot')]
  save(fresh.trackFile, 'new sound'); save(join(fresh.folder, 'parts/new-1.wav'), 'take'); save(join(fresh.folder, 'memory.json'), 'new')
  save(old.trackFile, 'old sound'); save(join(old.folder, 'parts/old-1.wav'), 'take'); save(join(old.folder, 'voices/steve/memory.json'), 'steve')
  save(other.trackFile, 'pot')
  const record = join(root, 'texts.md')
  const entry = (one, text) => recordGenerated(record, { name: one.name, voice: 'david', track: nameOf(one.trackFile), made: 0, direction: '', text })
  entry(old, 'old'); entry(other, 'pot'); entry(fresh, 'new')
  fold(planFold([fresh], [old, other], sameText), record, nameOf)
  assert.equal(readFileSync(old.trackFile, 'utf8'), 'new sound')
  assert.deepEqual(readdirSync(join(old.folder, 'parts')), ['new-1.wav'])
  assert.ok(existsSync(join(old.folder, 'voices/steve/memory.json')) && existsSync(other.trackFile) && !existsSync(fresh.trackFile))
  assert.deepEqual(readGenerated(record).map(({ track, text }) => [track, text]), [['main/2. Pot.wav', 'pot'], ['main/1. Kettle.wav', 'new']])
})

test('nothing is folded when a script is not made, or its text is not in one other document', () => {
  const [made, missing] = [script('half', '1. Kettle', 'new'), script('half', '2. Pot', 'pot')]
  save(made.trackFile, 'sound')
  const main = [script('main', '1. Kettle', 'new'), script('main', '2. Pot', 'pot')]
  assert.throws(() => planFold([made, missing], main, sameText), /2\. Pot: not made yet/)
  assert.throws(() => planFold([made], [script('main', '1. Kettle', 'older')], sameText), /no other document/)
  assert.throws(() => planFold([made], [...main, main[0]], sameText), /several/)
})
