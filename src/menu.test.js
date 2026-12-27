import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { cleanPath, sections, typed } from './menu.js'

test('a dragged file loses its quotes', () => {
  assert.equal(cleanPath(' "C:\\My clips\\one.wav" '), 'C:\\My clips\\one.wav')
  assert.equal(cleanPath("& 'C:\\My clips\\one.wav'"), 'C:\\My clips\\one.wav')
  assert.equal(cleanPath('one.wav'), 'one.wav')
})

test('the menu shows the command to type', () => {
  assert.equal(typed(['narrate', 'kitchen', 'The Kettle']), 'npm run narrate kitchen "The Kettle"')
})

test('choices without questions are commands of package.json', async () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const direct = sections.flatMap(({ choices }) => choices).filter(({ ask }) => ask.constructor.name === 'Function' && ask.length === 0)
  for (const { ask } of direct) assert.ok(scripts[ask()[0]], ask()[0])
})
