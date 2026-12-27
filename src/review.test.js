import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { rejectTakes } from './narrate.js'
import { createReview } from './review.js'

const track = (name, made, problem = 'May not sound like the voice') => ({ document: 'Doc', name, title: name, voice: 'borat', track: { file: `${name}.wav`, made }, problem })
async function inFolder(action) {
  const folder = mkdtempSync(join(tmpdir(), 'review-'))
  try { await action(folder) } finally { rmSync(folder, { recursive: true, force: true }) }
}

test('doubtful tracks wait for the user, a good new track clears the doubt', () => inFolder((folder) => {
  const file = join(folder, 'review.json')
  const review = createReview(file)
  review.judge(track('a', 1))
  review.judge(track('b', 1))
  review.judge({ ...track('c', 1), problem: undefined })
  assert.ok(review.isOpen(track('a')))
  review.judge({ ...track('b', 2), problem: undefined })
  assert.deepEqual(createReview(file).open().map(({ name }) => name), ['a'])
}))

test('several are decided at once, and a kept track is not asked about again until it changes', () => inFolder((folder) => {
  const review = createReview(join(folder, 'review.json'))
  assert.equal(review.addEarlier([track('a', 1), track('b', 1), track('c', 1)]), 3)
  assert.equal(review.keep(['Doc/a/borat', 'Doc/b/borat']).length, 2)
  assert.deepEqual(review.open().map(({ name }) => name), ['c'])
  assert.equal(review.addEarlier([track('a', 1), track('b', 2)]), 1)
  assert.deepEqual(review.remove(['Doc/b/borat', 'Doc/c/borat', 'unknown']).map(({ name }) => name).sort(), ['b', 'c'])
  assert.equal(review.open().length, 0)
}))

test('rejected takes stay in memory but are not used again', () => inFolder((folder) => {
  mkdirSync(folder, { recursive: true })
  const file = join(folder, 'memory.json')
  writeFileSync(file, JSON.stringify({ takes: { key: { 1: {}, 3: {} } }, offsets: {} }))
  rejectTakes(folder)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { takes: { key: { 1: {}, 3: {} } }, offsets: { key: 3 } })
}))
