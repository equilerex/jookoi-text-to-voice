import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { logFailures, readFailures, summarizeFailures } from './failures.js'

test('failures are logged and counted per voice and reason', () => {
  const folder = mkdtempSync(join(tmpdir(), 'failures-'))
  try {
    const file = join(folder, 'failures.jsonl')
    assert.equal(summarizeFailures(readFailures(file)), 'No failures logged')
    const failure = { kind: 'take', script: 'Doc/One', voice: 'gollum', take: 1, reason: 'other voice', detail: 'match 0.30, needs 0.4' }
    logFailures([failure, { ...failure, take: 2 }], file)
    logFailures([{ ...failure, voice: 'david', reason: 'words' }], file)
    const [first, second] = summarizeFailures(readFailures(file)).split('\n')
    assert.match(first, /2 {2}gollum +other voice/)
    assert.match(second, /1 {2}david +words/)
  } finally { rmSync(folder, { recursive: true, force: true }) }
})
