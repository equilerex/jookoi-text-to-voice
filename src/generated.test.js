import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { splitDocument } from './document.js'
import { changeSince, readGenerated, recordGenerated, spokenBy, spokenByTrack } from './generated.js'
import { addSingleRun } from './single.js'

const folder = mkdtempSync(join(tmpdir(), 'generated-test-'))
after(() => rmSync(folder, { recursive: true, force: true }))

test('a new text is added to the record, the old one stays, the same one is written once', () => {
  const file = join(folder, 'generated/texts.md')
  const entry = { name: '1. Kettle', voice: 'david', track: 'Fox\\Kitchen\\1. Kettle.wav', made: 0, direction: 'Calm [at first].', text: 'One line.\n\nAnother.' }
  assert.ok(recordGenerated(file, entry))
  assert.ok(!recordGenerated(file, { ...entry, text: 'One line.\r\n\r\nAnother.' }))
  assert.ok(recordGenerated(file, { ...entry, text: 'New words.' }))
  const entries = readGenerated(file)
  assert.deepEqual(entries.map(({ text }) => text), ['One line.\n\nAnother.', 'New words.'])
  assert.equal(entries[0].direction, entry.direction)
  const now = spokenBy(entry.track, spokenByTrack(entries))
  assert.equal(changeSince(now, { direction: entry.direction, text: 'New  words.' }), '')
  assert.equal(changeSince(now, { direction: 'Loud.', text: 'New words.' }), 'direction')
  assert.equal(changeSince(now, { direction: entry.direction, text: 'Other.' }), 'words')
  assert.equal(changeSince(undefined, entry), 'unknown')
})

test('a single run is added under its own name, and the first one is already a titled script', () => {
  const file = join(folder, 'Single runs.md')
  const run = { name: '7. Kettle v2', group: 'Kitchen', voice: 'david', direction: 'Be\nglad.', text: 'It boils.\n\nAgain (laugh).', from: 'Fox / 7. Kettle' }
  assert.equal(addSingleRun(file, run).name, run.name)
  const { undo } = addSingleRun(file, { ...run, name: 'Other' })
  assert.deepEqual(splitDocument(readFileSync(file, 'utf8'), true).map(({ name, group }) => [name, group]), [['7. Kettle v2', 'Kitchen'], ['Other', 'Kitchen']])
  undo()
  assert.equal(splitDocument(readFileSync(file, 'utf8'), true).length, 1)
})

test('a single run that would be read differently, or has a used or unusable name, is refused and not saved', () => {
  const file = join(folder, 'Refused.md')
  const run = { name: 'Fine', voice: 'david', text: 'It boils.' }
  for (const [change, message] of [
    [{ name: '' }, /name/], [{ name: 'a/b' }, /file name/], [{ voice: '' }, /voice/], [{ text: '' }, /text/], [{ text: 'It boils and' }, /cut off/],
    [{ text: 'It boils.\n\n## Next\n\nMore.' }, /as written/], [{ text: 'It boils.\n\n// Not this.' }, /as written/], [{ text: 'It [pause] boils.' }, /Unknown cue/],
  ]) assert.throws(() => addSingleRun(file, { ...run, ...change }), message)
  assert.throws(() => addSingleRun(file, run, () => true), /already used/)
  assert.ok(!existsSync(file))
})
