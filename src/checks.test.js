import assert from 'node:assert/strict'
import { test } from 'node:test'
import { failuresOf, isGood, problemOf, score, voiceMatch, wordErrors } from './checks.js'
import { rankTakes } from './narrate.js'

test('takes with wrong words or distortion lose to clean ones', () => {
  assert.equal(wordErrors("She doesn't run.", 'she doesnt run'), 0)
  assert.equal(wordErrors('one two three four', 'one two four'), 0.25)
  const clean = { errors: 0, clipped: 0, match: 0.7, pace: 15 }
  assert.ok(isGood(clean) && isGood({ ...clean, errors: 0.2 }) && !isGood({ ...clean, errors: 0.3 }) && !isGood({ ...clean, clipped: 300 }) && !isGood({ ...clean, match: 0.1 }))
  assert.ok(isGood({ ...clean, match: 0.45, lowestMatch: 0.4 }) && !isGood({ ...clean, match: 0.45 }))
  assert.ok(score(clean, 15) > score({ ...clean, match: 0.8, errors: 0.1 }, 15))
  assert.ok(score({ ...clean, match: 0.75, pitchRange: 14, levelRange: 14 }, 15) > score({ ...clean, match: 0.88, pitchRange: 9, levelRange: 11 }, 15), 'lively beats flat')
  assert.ok(score(clean, 15) > score({ ...clean, match: 0.8, clipped: 300 }, 15))
  assert.ok(score(clean, 15) > score({ ...clean, pace: 30 }, 15))
  assert.ok(Math.abs(voiceMatch([1, 0], [1, 0]) - 1) < 1e-9 && voiceMatch([1, 0], [0, 1]) === 0)
})

test('a missing accent is not a wrong word', () => {
  assert.equal(wordErrors('A woman from Malmö.', 'a woman from Malmo'), 0)
})

test('a word heard as two is not a mistake, a missing or wrong word is', () => {
  assert.equal(wordErrors('interspecies cooperation tonight', 'interspecies co operation to night'), 0)
  assert.equal(wordErrors('the after party', 'the afterparty'), 0)
  assert.equal(wordErrors('one two three four', 'one two four'), 0.25)
  assert.equal(wordErrors('one two', 'one ten'), 0.5)
  assert.equal(wordErrors('one', ''), 1)
})

test('a good take beats a livelier one that is not good, and the problem is named', () => {
  const plain = { errors: 0, clipped: 0, match: 0.61, pace: 15, pitchRange: 5, levelRange: 8 }
  const lively = { ...plain, match: 0.59, pitchRange: 18, levelRange: 18 }
  assert.ok(score(lively, 15) > score(plain, 15))
  assert.deepEqual(rankTakes([lively, plain]), [plain, lively])
  assert.equal(problemOf(plain), undefined)
  assert.match(problemOf(lively), /not sound like the voice/)
  assert.match(problemOf({ ...plain, errors: 1, heard: '' }), /could not make out/)
  assert.match(problemOf({ ...plain, errors: 0.5, heard: 'mumble' }), /Heard: "mumble"/)
})

test('every reason a take is not good is named, a good one has none', () => {
  const take = { errors: 0.2, heard: 'other words', clipped: 0, match: 0.7 }
  assert.deepEqual(failuresOf(take), [])
  assert.deepEqual(failuresOf({ ...take, errors: 0.5, clipped: 9, match: 0.3, lowestMatch: 0.4 }).map(({ reason }) => reason), ['words', 'distorted', 'other voice'])
  assert.deepEqual(failuresOf({ ...take, errors: 1, heard: '' }).map(({ reason }) => reason), ['nothing heard'])
})
