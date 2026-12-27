import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatProblems } from './tidy.js'

const direction = '[direction: Delighted, then dry.]'

test('scripts with their own directions have no format problems', () => {
  assert.deepEqual(formatProblems(`# Group\n\n## One\n\n${direction}\n\nOh, look!\n\n## Two\n\n[direction: Bitter.]\n\n(sigh) Never mind.`, []), [])
})

test('old cues, copied directions and missing voices are reported by title', () => {
  const problems = formatProblems(`## One\n\n// Voice: Nobody\n\n${direction}\n\n[wonder] Oh, look!\n\n## Two\n\n${direction}\n\nOh.\n\n## Three\n\n${direction}\n\nAh.`, [])
  assert.match(problems[0], /no voice "Nobody"/)
  assert.match(problems[1], /"One": Unknown cue \[wonder\]/)
  assert.match(problems[2], /"Three": same direction as "Two"/)
  assert.equal(problems.length, 3)
})
