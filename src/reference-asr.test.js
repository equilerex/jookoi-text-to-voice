import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeWav } from './audio.js'
import { Stopped } from './children.js'
import { referenceTranscript, transcripts } from './reference-asr.js'

test('reference errors identify the file, audio and failure stage without including other transcripts', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'reference-asr-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'reference.wav')
  writeWav(file, { rate: 16000, samples: new Float32Array(16000).fill(0.1) })
  const check = output => referenceTranscript(file, 'abc123', 'canary_asr', async () => {
    if (output instanceof Error) throw output
    return { id: 'f0000', output }
  }, () => {})
  for (const [output, reason] of [
    ['', 'empty stdout'],
    ['request_id=f0001\ntext_output=private', 'missing request ID'],
    ['request_id=f0000\n', 'missing text_output'],
    ['request_id=f0000\r\ntext_output=  \r\n', 'empty text_output'],
    [new Error('reached max_tokens before EOS'), 'engine failure'],
  ]) {
    await assert.rejects(check(output), ({ message }) => {
      assert.match(message, /abc123.*canary_asr.*16000 Hz, 1\.00 s/)
      assert.ok(message.includes(reason))
      assert.doesNotMatch(message, /private/)
      return true
    })
  }
  await assert.rejects(check(new Stopped()), Stopped)
  assert.equal(await check('request_id=f0000\r\ntext_output= Hello.\r\n'), 'Hello.')
  assert.deepEqual([...transcripts('request_id=b\ntext_output=Two\nrequest_id=a\ntext_output=One')], [['b', 'Two'], ['a', 'One']])
})

test('only missing responses get one retry and recovered failures remain visible', async () => {
  const logs = []
  const replies = ['', 'request_id=x\ntext_output=Recovered']
  const result = await referenceTranscript('reference.wav', 'key', 'listener',
    async () => ({ id: 'x', output: replies.shift() }), line => logs.push(line))
  assert.equal(result, 'Recovered')
  assert.equal(logs.length, 1)
  assert.match(logs[0], /empty stdout/)
  let calls = 0
  await assert.rejects(referenceTranscript('missing.wav', 'key', 'listener', async () => {
    calls++
    return { id: 'x', output: 'request_id=x\ntext_output=' }
  }), /empty text_output/)
  assert.equal(calls, 1)
})
