import assert from 'node:assert/strict'
import test from 'node:test'
import { textsOf } from './listen.js'

test('every clip gets the text it speaks, or the text of its script', () => {
  const script = (name, voice, text, asked = '') => ({ name, title: `${name}.`, group: 'Groups', voice, text, asked, versions: [{ file: 'private' }] })
  const documents = [{ document: 'Safari-regen-Steve', scripts: [script('A', 'steve', 'regen')] }, { document: 'Safari-Steve', scripts: [script('A', 'steve', 'now'), script('C', '', 'old one', 'Original 2026')] }]
  const generated = [{ track: 'Safari-Steve/A.wav', made: '2026-12-26T10:00:00.123Z', voice: 'steve', text: 'as spoken' }]
  const made = Date.parse('2026-12-26T10:00:00.123Z') + 0.4
  const clips = [{ name: 'A', hash: 'h1', track: 'X:/out/Safari-Steve/A.wav', made }, { name: 'A', hash: 'h2', track: 'X:/out/Safari-Steve/A.wav', made: 5 }, { name: 'C', hash: 'h3' }, { name: 'Gone', hash: 'h4' }]
  assert.deepEqual(textsOf(clips, documents, generated, (file) => file.replaceAll('\\', '/').replace('X:/out/', '')), {
    h1: { title: 'A.', voice: 'steve', group: 'Groups', text: 'as spoken' },
    h2: { title: 'A.', voice: 'steve', group: 'Groups', text: 'now' },
    h3: { title: 'C.', voice: 'Original 2026', group: 'Groups', text: 'old one' },
  })
})
