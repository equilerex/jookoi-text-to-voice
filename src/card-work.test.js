import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { cardWork, isCardBusy } from './card-work.js'

test('card jobs run one after the other, and the page is not held up', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'card-work-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const [log, slow] = [join(folder, 'log.txt'), join(folder, 'slow.mjs')]
  writeFileSync(log, '')
  // Blocks its own thread, like reading many clips does.
  writeFileSync(slow, `import { appendFileSync } from 'node:fs'; import { workerData } from 'node:worker_threads'
    const [{ name }] = workerData.items; const log = ${JSON.stringify(log)}
    appendFileSync(log, 'start ' + name + ' '); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); appendFileSync(log, 'end ' + name + ' ')`)
  const file = pathToFileURL(slow)
  let ticks = 0
  const timer = setInterval(() => ticks++, 20)
  cardWork('update', [{ name: 'a', open: () => {} }], file)
  const both = cardWork('update', [{ name: 'b' }], file)
  assert.ok(isCardBusy())
  await both
  clearInterval(timer)
  assert.equal(readFileSync(log, 'utf8').trim(), 'start a end a start b end b')
  assert.ok(ticks > 10, `only ${ticks} ticks`)
  await new Promise(setImmediate)
  assert.ok(!isCardBusy())
})

test('the real thread loads and ends by itself', async (t) => {
  const errors = t.mock.method(console, 'error', () => {})
  await cardWork('remove', [{ document: 'No such document', name: 'No such script, only for a test' }])
  assert.equal(errors.mock.callCount(), 0)
})
