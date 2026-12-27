import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createQueue } from './queue.js'

const scripts = (count, extra = {}) => Array.from({ length: count }, (_, i) => ({ document: 'Doc', name: `s${i}`, title: `s${i}`, voice: 'david', ...extra }))
const states = (queue) => Object.fromEntries(queue.items().map(({ name, state }) => [name, state]))
const prepare = ({ name }) => ({ name })
const renderAll = async (group, { onDone }) => group.forEach(({ item }) => onDone(item))

async function withFile(action) {
  const folder = mkdtempSync(join(tmpdir(), 'queue-'))
  try { await action(join(folder, 'queue.json')) } finally { rmSync(folder, { recursive: true, force: true }) }
}

test('each script gets its own render even when consecutive scripts share a voice', () => withFile(async (file) => {
  const groups = []
  const queue = createQueue({ file, prepare, render: (group, on) => { groups.push(group.map(({ item }) => item.name + item.voice)); return renderAll(group, on) } })
  queue.start([...scripts(2), ...scripts(2, { voice: 'steve' }), ...scripts(10)])
  await queue.run()
  assert.deepEqual(groups, ['s0david', 's1david', 's0steve', 's1steve', ...scripts(10).slice(2).map(item => item.name + item.voice)].map(name => [name]))
}))

test('documents are made in the order they were queued, queueing again changes it', () => withFile(async (file) => {
  const groups = []
  const queue = createQueue({ file, prepare, render: (group, on) => { groups.push(group.map(({ item }) => item.document + item.name)); return renderAll(group, on) } })
  queue.hold([...scripts(2, { document: 'A' }), ...scripts(2, { document: 'B' })])
  queue.hold([...scripts(2, { document: 'B' }), ...scripts(2, { document: 'A' })])
  queue.startHeld()
  await queue.run()
  assert.deepEqual(groups, [['Bs0'], ['Bs1'], ['As0'], ['As1']])
}))

test('a run makes only what was picked, held scripts wait', () => withFile(async (file) => {
  const queue = createQueue({ file, prepare, render: renderAll })
  queue.hold(scripts(3))
  queue.start([{ document: 'Doc', name: 'picked', title: 'picked', voice: 'david' }])
  await queue.run()
  assert.deepEqual(states(queue), { s0: 'held', s1: 'held', s2: 'held', picked: 'done' })
  queue.startHeld()
  await queue.run()
  assert.ok(Object.values(states(queue)).every((state) => state === 'done'))
}))

test('failures never stop the run, a second try comes at the end, a broken text gets none', () => withFile(async (file) => {
  const tries = {}
  const queue = createQueue({
    file, rest: 1,
    prepare: (item) => { if (item.name === 's5') throw new Error('unknown cue'); return prepare(item) },
    render: async (group, { onDone, onError }) => {
      group.forEach(({ item }) => { tries[item.name] = (tries[item.name] ?? 0) + 1 })
      if (group.some(({ item }) => item.name === 's0') && tries.s0 === 1) throw new Error('out of memory')
      group.forEach(({ item }) => item.name === 's9' ? onError(item, new Error('always broken')) : onDone(item))
    },
  })
  queue.start(scripts(12))
  await queue.run()
  assert.deepEqual(Object.entries(states(queue)).filter(([, state]) => state !== 'done'), [['s5', 'failed'], ['s9', 'failed']])
  assert.deepEqual([tries.s0, tries.s9, tries.s5], [2, 2, undefined])
}))

test('stop ends at once and everything not made is held', () => withFile(async (file) => {
  let interrupt
  const queue = createQueue({ file, prepare, stopPrograms: () => interrupt(new Error('Stopped')), render: (group, { onDone }) => new Promise((_, fail) => { onDone(group[0].item); interrupt = fail; setTimeout(() => queue.stop(), 5) }) })
  queue.start(scripts(6))
  await queue.run()
  assert.deepEqual(states(queue), { s0: 'done', s1: 'held', s2: 'held', s3: 'held', s4: 'held', s5: 'held' })
  assert.equal(queue.isRunning(), false)
}))

test('a crash loses nothing: what was being made is held after a restart, and never starts by itself', () => withFile(async (file) => {
  const queue = createQueue({ file, prepare, render: (group, { onDone }) => { onDone(group[0].item); return new Promise(() => {}) } })
  queue.start(scripts(6))
  queue.run()
  await new Promise((done) => setTimeout(done, 5))
  const restarted = createQueue({ file, prepare, render: renderAll })
  assert.deepEqual(states(restarted), { s1: 'held', s2: 'held', s3: 'held', s4: 'held', s5: 'held' })
  restarted.startHeld()
  await restarted.run()
  assert.ok(Object.values(states(restarted)).every((state) => state === 'done'))
}))

test('the text is read when its turn comes, and scripts added during a run join it in order', () => withFile(async (file) => {
  let text = 'old'
  const seen = []
  const queue = createQueue({
    file, prepare: () => ({ text }),
    render: async (group, { onDone }) => {
      seen.push([group[0].item.voice, group[0].files.text])
      if (seen.length === 1) { text = 'edited'; queue.start(scripts(1, { voice: 'adam', name: 'late', title: 'late' })) }
      group.forEach(({ item }) => onDone(item))
    },
  })
  queue.start([...scripts(1), ...scripts(1, { voice: 'steve', name: 'last' })])
  await queue.run()
  assert.deepEqual(seen, [['david', 'old'], ['steve', 'edited'], ['adam', 'edited']])
}))

test('the next group starts while the last one is finished, and a failure there gets a second try', () => withFile(async (file) => {
  const events = []
  const queue = createQueue({
    file, prepare, rest: 1,
    render: async (group, { onDone, onError }) => {
      const [{ item: { name } }] = group
      const first = !events.includes(`record ${name}`)
      events.push(`record ${name}`)
      const finishing = new Promise((done) => setTimeout(done, 20)).then(() => {
        events.push(`finish ${name}`)
        group.forEach(({ item }) => item.name === 's0' && first ? onError(item, new Error('effect failed')) : onDone(item))
      })
      return { finishing }
    },
  })
  queue.start(scripts(3))
  await queue.run()
  assert.deepEqual(events, ['record s0', 'record s1', 'record s2', 'finish s0', 'finish s1', 'finish s2', 'record s0', 'finish s0'])
  assert.ok(Object.values(states(queue)).every((state) => state === 'done'))
}))

test('a stop while tracks are finished waits for them and holds what was not made', () => withFile(async (file) => {
  const interrupts = []
  const queue = createQueue({
    file, prepare,
    stopPrograms: () => interrupts.forEach(fail => fail(new Error('Stopped'))),
    render: async () => {
      if (!interrupts.length) setTimeout(() => queue.stop(), 5)
      return { finishing: new Promise((_, fail) => interrupts.push(fail)) }
    },
  })
  queue.start(scripts(2))
  await queue.run()
  assert.deepEqual(states(queue), { s0: 'held', s1: 'held' })
}))

test('one script can wait in several voices', () => withFile(async (file) => {
  const queue = createQueue({ file, prepare, render: renderAll })
  queue.hold([...scripts(1), ...scripts(1, { voice: 'steve' }), ...scripts(1)])
  assert.deepEqual(queue.items().map(({ voice }) => voice), ['steve', 'david'])
}))

test('an unreadable queue file is set aside', () => withFile(async (file) => {
  writeFileSync(file, '[{"id": "half')
  assert.deepEqual(createQueue({ file, prepare, render: renderAll }).items(), [])
  assert.ok(existsSync(`${file}.broken`))
  assert.match(readFileSync(`${file}.broken`, 'utf8'), /half/)
}))

test('a window that is not making the tracks never writes the queue', () => withFile(async (file) => {
  let finish
  const gate = new Promise((done) => { finish = done })
  const owner = createQueue({ file, prepare, render: async (group, on) => { await gate; await renderAll(group, on) } })
  owner.start(scripts(3))
  const run = owner.run()
  const before = readFileSync(file, 'utf8')
  let busy = true
  const other = createQueue({ file, prepare, render: renderAll, busyElsewhere: () => busy })
  assert.deepEqual(states(other), { s0: 'making', s1: 'waiting', s2: 'waiting' })
  assert.throws(() => other.startHeld(), /Another window/)
  other.release()
  assert.equal(readFileSync(file, 'utf8'), before)
  finish()
  await run
  busy = false
  assert.deepEqual(states(other), {})
  other.hold(scripts(1))
  assert.deepEqual(states(owner), { s0: 'held' })
}))

test('looking at the queue does not write it', () => withFile(async (file) => {
  const left = JSON.stringify([{ document: 'Doc', name: 'a', title: 'a', voice: 'david', state: 'making', tries: 0 }])
  writeFileSync(file, left)
  assert.deepEqual(states(createQueue({ file, prepare, render: renderAll })), { a: 'held' })
  assert.equal(readFileSync(file, 'utf8'), left)
}))

test('reading items right after startHeld or start keeps them waiting', () => withFile(async (file) => {
  const queue = createQueue({ file, prepare, render: renderAll })
  queue.hold(scripts(2))
  queue.startHeld()
  assert.deepEqual(states(queue), { s0: 'waiting', s1: 'waiting' })
  await queue.run()
  assert.deepEqual(states(queue), { s0: 'done', s1: 'done' })
}))

test('a script that was renamed or taken out after it was queued leaves the queue, it did not fail', () => withFile(async (file) => {
  const failed = []
  const prepareChanged = (item) => { if (item.name === 's1') throw Object.assign(new Error('not there any more'), { gone: true }); return prepare(item) }
  const queue = createQueue({ file, prepare: prepareChanged, render: renderAll, onFailed: (item) => failed.push(item.name) })
  queue.start(scripts(3))
  await queue.run()
  assert.deepEqual(states(queue), { s0: 'done', s2: 'done' })
  assert.deepEqual(failed, [])
}))
