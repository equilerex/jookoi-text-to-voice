import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { hasRecording, listVoices, loadVoice } from './voice.js'

function withVoices(voices, action, clips = {}) {
  const parent = mkdtempSync(join(tmpdir(), 'voices-'))
  try {
    for (const [name, settings] of Object.entries(voices)) {
      mkdirSync(join(parent, name, 'performances'), { recursive: true })
      writeFileSync(join(parent, name, 'voice.json'), JSON.stringify(settings))
      if (clips[name]) writeFileSync(join(parent, name, 'clip.json'), JSON.stringify(clips[name]))
      for (const file of ['reference.wav', 'performances/sly.wav']) writeFileSync(join(parent, name, file), '')
    }
    action((name) => loadVoice(name, parent), parent)
  } finally { rmSync(parent, { recursive: true, force: true }) }
}

test('every voice has only its own character', () => withVoices({
  naturalist: { passage: { character: 'A hushed naturalist.', pace: 'Speak slowly.' }, takes: 1 }, ranger: { description: 'booming and joyful' }, newcomer: {},
}, (load, parent) => {
  assert.deepEqual(listVoices(parent), ['naturalist', 'newcomer', 'ranger'])
  assert.deepEqual(load('naturalist').passage, { character: 'A hushed naturalist.', pace: 'Speak slowly.' })
  assert.deepEqual([load('ranger').passage.character, load('ranger').passage.pace, load('ranger').takes], ['Booming and joyful.', '', 1])
  assert.equal(load('newcomer').passage.character, 'Natural and expressive.')
}))

test('a voice without its recording is known', () => withVoices({ ready: {}, waiting: { reference: 'mine.wav' } }, (load, parent) => {
  assert.deepEqual(['ready', 'waiting'].map((name) => hasRecording(name, parent)), [true, false])
  assert.throws(() => load('waiting'), /voice:make waiting/)
}))

test('a clip is named in clip.json', () => withVoices({ lively: {}, plain: {}, lost: {}, wordless: {} }, (load, parent) => {
  assert.deepEqual(load('lively').clip, { path: join(parent, 'lively', 'performances', 'sly.wav'), says: 'Hello.' })
  assert.equal(load('plain').clip, undefined)
  assert.throws(() => load('lost'), /clip gone.wav does not exist/)
  assert.throws(() => load('wordless'), /needs "file" and "says"/)
}, {
  lively: { file: 'performances/sly.wav', says: 'Hello.' }, lost: { file: 'gone.wav', says: 'Hello.' }, wordless: { file: 'performances/sly.wav' },
}))

test('mistakes in a voice.json are named', () => withVoices({ typo: { refrence: 'x.wav' }, many: { takes: 0 }, effect: { passageEffect: 'robot' } }, (load) => {
  assert.throws(() => load('typo'), /unknown setting refrence/)
  assert.throws(() => load('many'), /"takes"/)
  assert.throws(() => load('effect'), /unknown passageEffect/)
  assert.throws(() => load('nobody'), /No voice "nobody"/)
}))
