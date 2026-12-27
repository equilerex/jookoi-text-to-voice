import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { designRequests, explainFailure, speechRequests } from './engine.js'
import { duration, progressText } from './progress.js'
import { lockRun } from './run-lock.js'
import { summarize } from './telemetry.js'

test('progress shows count and time left', () => {
  assert.equal(progressText('Recording', 5, 20, 20), 'Recording [#####...............] 5/20, about 60 s left')
  assert.match(progressText('Recording', 3, 12, 110, 60), /about 4 min left/) // 25 s each after the first
  assert.match(progressText('Recording', 0, 20, 9), /0\/20, loading the model/)
  assert.equal(duration(3 * 3600 + 600), '3 h 10 min')
})

test('a second run is refused, a lock left by a crash is not', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lock-')), 'running.json')
  const unlock = lockRun(file, 'narrate a', () => false)
  assert.throws(() => lockRun(file, 'narrate b', () => false), /Already running since .*narrate a/)
  unlock()
  writeFileSync(file, '{"pid":999999999,"what":"old"}')
  lockRun(file, 'narrate c', () => false)()
  assert.throws(() => lockRun(file, 'narrate d', () => true), /already busy/)
})

test('engine failures are explained', () => {
  assert.match(explainFailure('ggml: failed to allocate CUDA0 buffer'), /ran out of memory/)
  assert.equal(explainFailure('load_backend: loaded\nbad request'), 'bad request')
})

test('a take carries on from its clip, a designed voice only has a description', () => {
  const [take] = speechRequests([{ text: 'One.', clip: { path: 'sly.wav', says: 'Hello' }, direction: 'Dry.', seed: 2 }])
  assert.deepEqual([take.text, take.voice_ref, take.seed, take.options.reference_text, take.options.instruct], ['One.', 'sly.wav', 2, 'Hello', 'Dry.'])
  const [designed] = designRequests([{ text: 'Hello.', description: 'An old sailor (tired)', seed: 1 }])
  assert.deepEqual([designed.text, designed.voice_ref], ['(An old sailor  tired )Hello.', undefined])
})

test('telemetry sums steps and names what limits the card', () => {
  const text = summarize([
    { type: 'step', step: 'voice', started: 0, seconds: 40, takes: 10, firstTake: 8, audioSeconds: 80 },
    { type: 'gpu', at: 5000, load: 90, memory: 4096, memoryTotal: 6144, clock: 900, clockMax: 2100, power: 40, powerLimit: 55, heat: 63, limits: 0x24 },
  ].map((entry) => JSON.stringify(entry)).join('\n'))
  assert.match(text, /10 takes, 4\.0 s each/)
  assert.match(text, /0\.50 s of work per second/)
  assert.match(text, /power limit 100% of the time, by heat 100%/)
})
