import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wordDiff } from '../app/diff.js'

const changed = (pieces) => pieces.filter((piece) => piece.changed).map(({ text }) => text.trim())
const whole = (pieces) => pieces.map(({ text }) => text).join('')

test('only the changed words are marked, and both texts stay whole', () => {
  const [before, after] = ['Welcome to the old kitchen.\n\nSit down.', 'Welcome to the new kitchen.\n\nPlease sit down.']
  const diff = wordDiff(before, after)
  assert.deepEqual(changed(diff.before), ['old', 'Sit'])
  assert.deepEqual(changed(diff.after), ['new', 'Please sit'])
  assert.equal(whole(diff.before), before)
  assert.equal(whole(diff.after), after)
})

test('spacing does not count, and an empty text works', () => {
  assert.deepEqual(changed(wordDiff('one two', 'one\n\ntwo').after), [])
  assert.deepEqual(wordDiff('', 'new'), { before: [], after: [{ text: 'new', changed: true }] })
})
