import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moved, planMissing } from '../app/missing.js'

const doc = (document, voice, ...names) => ({ document, scripts: names.map((name) => ({ name, voice, text: `text of ${name}` })) })
const names = (plan) => plan.map(({ document }) => document)

test('documents come in the usual voice order, mixed ones last, finished ones not at all', () => {
  const mixed = { document: 'A mix', scripts: [...doc('', 'david', 'm1').scripts, ...doc('', 'god', 'm2').scripts] }
  const plan = planMissing([mixed, doc('Yoda', 'yoda', 'y'), doc('God', 'god', 'g'), doc('Steve', 'steve', 's'), doc('GLaDOS', 'glados', 'l'), doc('Special', 'david', 'd'), doc('Done', 'david')])
  assert.deepEqual(names(plan), ['Special', 'GLaDOS', 'Steve', 'God', 'A mix', 'Yoda'])
})

test('the order of the user wins, a document it does not know goes before later voices', () => {
  assert.deepEqual(names(planMissing([doc('David', 'david', 'd'), doc('God', 'god', 'g'), doc('Steve', 'steve', 's')], ['God', 'Gone', 'Steve'])), ['David', 'God', 'Steve'])
})

test('a script in two documents is made once: in the regen document, otherwise in the first', () => {
  const documents = [doc('Safari-GLaDOS', 'glados', 'a', 'b'), doc('Safari-regen-GLaDOS', 'glados', 'b', 'c'), doc('Review', 'yoda', 'y'), doc('Yoda', 'yoda', 'y')]
  const made = (plan) => plan.map(({ document, scripts, elsewhere }) => [document, scripts.map(({ name }) => name).join(), elsewhere])
  assert.deepEqual(made(planMissing(documents)), [['Safari-GLaDOS', 'a', 1], ['Safari-regen-GLaDOS', 'b,c', 0], ['Review', 'y', 0]])
  // A document that is left out makes nothing, so the other one keeps the script.
  assert.deepEqual(made(planMissing(documents, [], ['Safari-regen-GLaDOS', 'Review']).filter(({ wanted }) => wanted)), [['Safari-GLaDOS', 'a,b', 0], ['Yoda', 'y', 0]])
})

test('a document moves one place, never past the ends', () => {
  assert.deepEqual(moved(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b'])
  assert.deepEqual(moved(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c'])
})
