// What is to be made, in order. The page and the commands both use it. With a file it survives a crash or a restart.
// held: waits for the user. waiting: part of the run. making, done, failed: as they say.
// Only names are kept. The text is read when its turn comes, so edits always count.
import { existsSync, statSync } from 'node:fs'
import { readJson, writeSafely } from './safe-file.js'

const TOGETHER = 1 // Only takes of the same script may share a speech engine process.
const MOST_TRIES = 2
// One entry for each script and voice, so the same script can wait in several voices.
const itemId = ({ document, name, voice }) => `${document}/${name}/${voice}`

// prepare(item) returns what render needs, or throws when the text is wrong. An error with gone: true means the script was renamed or taken out, which is no failure.
// render(group, { onDone(item, extra), onError(item, error) }) makes the tracks.
// render may return { finishing }, a promise for work that does not need the graphics card. The next group starts meanwhile.
// busyElsewhere: another process is making tracks. The file belongs to that one, here it is only read.
export function createQueue({ file, prepare, render, stopPrograms = () => {}, busyElsewhere = () => false, onFailed = () => {}, rest = 60_000 }) {
  const items = new Map()
  let [running, stopping, wake, seen] = [false, false, () => {}, undefined]
  const all = () => [...items.values()]
  const changed = () => existsSync(file) ? statSync(file).mtimeMs : 0

  // A queue file that cannot be written must not end a run.
  function save() {
    if (!file || (!running && busyElsewhere())) return
    try {
      writeSafely(file, JSON.stringify(all(), null, 1))
      seen = changed()
    } catch (error) { console.error(`The queue could not be saved: ${error.message}`) }
  }
  const change = (item, changes) => { Object.assign(item, changes); save() }

  // Another window may have changed the file. What it left unfinished is held, a run never starts by itself. Nothing is written here.
  function refresh() {
    if (!file || running) return
    if (seen !== changed()) {
      seen = changed()
      items.clear()
      for (const item of readJson(file, [])) if (item.state !== 'done') items.set(itemId(item), { ...item, id: itemId(item) })
      if (!busyElsewhere()) hold()
    }
  }
  const hold = () => all().filter(({ state }) => state === 'waiting' || state === 'making').forEach((item) => { item.state = 'held' })
  const release = () => { hold(); save() }

  // Every change by the user goes through here.
  const edit = (action) => (...values) => {
    refresh()
    if (!running && busyElsewhere()) throw new Error('Another window is making tracks. Use that one, or wait until it is finished')
    action(...values)
    save()
  }

  function add(chosen, state) {
    if (!running) all().filter((item) => item.state === 'done').forEach(({ id }) => items.delete(id))
    for (const { document, name, title, voice, takes, again } of chosen) {
      const id = itemId({ document, name, voice })
      if (items.get(id)?.state === 'making' || (state === 'held' && items.get(id)?.state === 'waiting')) continue
      if (state === 'held') items.delete(id) // queued again, it takes its new place
      items.set(id, { id, document, name, title, voice, takes, again, state, tries: 0 })
    }
  }

  function fail(item, error, again) {
    if (stopping) return change(item, { state: 'held' })
    const tries = item.tries + 1
    console.error(`FAILED  ${item.title}: ${error.message}`)
    onFailed(item, error)
    change(item, { state: again && tries < MOST_TRIES ? 'waiting' : 'failed', tries, error: error.message })
  }

  // The next scripts of one document and voice in the order they were added, second tries last. Documents are finished one by one.
  function nextGroup() {
    const group = []
    const waiting = all().filter(({ state }) => state === 'waiting').sort((a, b) => a.tries - b.tries)
    for (const item of waiting) {
      if (group.length === TOGETHER) break
      const [first] = group
      if (first && (item.document !== first.item.document || item.voice !== first.item.voice || item.tries !== first.item.tries)) continue
      try { group.push({ item, files: prepare(item) }) } catch (error) {
        if (!error.gone) { fail(item, error, false); continue }
        console.log(`SKIPPED ${item.title}: ${error.message}`)
        items.delete(item.id)
        save()
      }
    }
    return group
  }

  return {
    items: () => { refresh(); return all() },
    isRunning: () => running,
    hold: edit((chosen) => add(chosen, 'held')),
    start: edit((chosen) => add(chosen, 'waiting')),
    startHeld: edit(() => {
      const left = all().filter(({ state }) => state === 'held' || state === 'failed')
      if (!left.length) throw new Error('The queue is empty')
      left.forEach((item) => Object.assign(item, { state: 'waiting', tries: 0, error: undefined }))
    }),
    remove: edit((ids) => ids.filter((id) => items.get(id) && items.get(id).state !== 'making').forEach((id) => items.delete(id))),
    release,
    stop() {
      if (!running) return
      stopping = true
      stopPrograms()
      wake()
    },
    async run() {
      [running, stopping] = [true, false]
      const finishing = new Set()
      try {
        while (!stopping) {
          const group = nextGroup()
          if (!group.length) {
            if (!finishing.size) break
            await Promise.all(finishing) // one that fails here can ask for a second try
            continue
          }
          group.forEach(({ item }) => Object.assign(item, { state: 'making', again: false })) // after a stop or a failure the new takes are kept
          save()
          const onDone = (item, extra) => change(item, { state: 'done', error: undefined, ...extra })
          const failUnfinished = (error) => group.filter(({ item }) => item.state === 'making').forEach(({ item }) => fail(item, error, true))
          try {
            const rendered = await render(group, { onDone, onError: (item, error) => fail(item, error, true) })
            const ending = Promise.resolve(rendered?.finishing).catch(failUnfinished).finally(() => finishing.delete(ending))
            finishing.add(ending)
          } catch (error) { failUnfinished(error) }
          // A whole failed group points at the machine. Time for the graphics card to recover.
          const troubled = group.every(({ item }) => item.state === 'waiting' || item.state === 'failed') && all().some(({ state }) => state === 'waiting')
          if (!stopping && troubled) {
            console.log(`Trying again in ${Math.round(rest / 1000)} s`)
            await new Promise((done) => { const timer = setTimeout(done, rest); wake = () => { clearTimeout(timer); done() } })
          }
        }
      } finally {
        await Promise.all(finishing)
        hold()
        save()
        running = false
      }
    },
  }
}
