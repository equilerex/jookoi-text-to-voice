import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askedVoice, chooseScripts, findScripts, readSettings, splitDocument, withoutScript } from './document.js'
import { fullDirection, readPassage, spokenWords } from './passage.js'
import { cleanFormat } from './tidy.js'

test('a document becomes one script per title, without group headings, tags or intro', () => {
  const scripts = splitDocument(['An intro.', '# **Safari**', '*Field notes.*', '## **1\\. The Pied Piper**', '*Groups / Button*', '', 'She slows down.', '', '---',
    '## **2\\. Why? \\& How: A/B**', 'He **really** waits.', '## **1\\. The Pied Piper**', 'It stops at', '', 'A leftover.'].join('\n'))
  assert.deepEqual(scripts.map(({ name }) => name), ['1. The Pied Piper', '2. Why & How AB', '1. The Pied Piper (2)'])
  assert.equal(scripts[0].source.trim(), 'She slows down.')
  assert.equal(scripts[1].source.trim(), 'He really waits.')
  assert.deepEqual(scripts.map(({ cutOff }) => cutOff), [undefined, undefined, 'It stops at'])
  assert.equal(findScripts(scripts, 'how').length, 1)
  assert.throws(() => findScripts(scripts, 'nope'), /No title/)
  assert.equal(splitDocument('# One title\n\nJust a story.'), undefined)
})

test('codes left by an editor are never read aloud', () => {
  const [first, second] = splitDocument('&#x20;\n## **1. Nude \\& Wet**\n\nSplash.\n\n&#x20;\n\n# &#x20;\n\n## 2. Next\n\nMore &amp; more.')
  assert.deepEqual([first.title, first.source.trim(), second.title, second.source.trim()], ['1. Nude & Wet', 'Splash.', '2. Next', 'More & more.'])
})

test('a heading without text groups the titles under it, and cleaning only changes layout', () => {
  const messy = '```markdown\n\\# Peacocks\n##**One**\nHello there.\n## Two\nGoodbye now.\n```'
  const [first, second] = splitDocument(cleanFormat(messy))
  assert.deepEqual([first.group, first.title, second.group], ['Peacocks', 'One', 'Peacocks'])
  assert.equal(cleanFormat(cleanFormat(messy)), cleanFormat(messy))
})

test('a script asks for its voice in a note or in the settings block', () => {
  const [first, last] = splitDocument('```markdown\n## One\n// Peacocks, Voice: GLaDOS\nHello there.\n## Two\nGoodbye now.\n```')
  assert.equal(askedVoice(first.source), 'GLaDOS')
  assert.equal(askedVoice(last.source), undefined)
  assert.equal(last.cutOff, undefined)
  assert.equal(askedVoice('---\nvoice: steve\n---\nHello.'), 'steve')
  assert.throws(() => readSettings('---\nlanguage: Danish\n---\nHej.'), /Only voice: is used/)
})

test('a script is one passage, performed whole', () => {
  const passage = readPassage('---\nvoice: david\n---\n// Voice: David\n[direction: Delighted, then dry.]\n\nOh, look!\n\n(sigh) Never mind.')
  assert.deepEqual(passage, { direction: 'Delighted, then dry.', text: 'Oh, look!\n\n(sigh) Never mind.' })
  assert.equal(spokenWords(passage.text), 'Oh, look! Never mind.')
  assert.deepEqual(readPassage('Just text.'), { direction: '', text: 'Just text.' })
  assert.throws(() => readPassage('[wonder] Oh, look!'), /Unknown cue \[wonder\]/)
  assert.throws(() => readPassage('[direction: Dry.]\n[direction: Wet.]\nOh.'), /at most one/)
  assert.throws(() => readPassage('[direction: Dry.]\nOh (gasps) no.'), /Unknown sound/)
  assert.throws(() => readPassage('[direction: Dry.]\n// note'), /no text/)
})

test('the voice adds who speaks and the pace around the scene', () => {
  const own = { character: 'A tired pirate.', pace: 'Speak slowly.' }
  assert.equal(fullDirection('He finds a sock.', own), 'A tired pirate. He finds a sock. Speak slowly.')
  assert.equal(fullDirection('', own), 'A tired pirate. Speak slowly.')
})

test('next takes scripts without a track, and leaves out what is cut off', () => {
  const scripts = [{ title: 'A', made: true }, { title: 'B', cutOff: 'and then' }, { title: 'C' }, { title: 'D' }]
  assert.deepEqual(chooseScripts(scripts, 'next', '1', ({ made }) => made).map(({ title }) => title), ['C'])
  assert.throws(() => chooseScripts(scripts, 'next', 'x', () => false), /needs a number/)
})

test('one script is taken out of a document, and the others stay exactly as they were', () => {
  const source = '# Kitchen\n\n## The Kettle\n\n// Voice: david\n\nIt boils.\n\n---\n\n## The Pot\n\nIt waits.\n\n# Garden\n\n## The Kettle Two\n\nIt rains.\n'
  const left = withoutScript(source, 'The Pot')
  assert.deepEqual(splitDocument(left).map(({ name, group }) => [name, group]), [['The Kettle', 'Kitchen'], ['The Kettle Two', 'Garden']])
  assert.ok(!left.includes('It waits') && left.includes('// Voice: david'))
  assert.equal(withoutScript('# G\n\n## Only\n\nText.\n', 'Only'), '')
})
