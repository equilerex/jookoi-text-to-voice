// Work on the SD card reads and compares many clips and takes seconds. It runs in a thread of its own, one job after the other,
// so that the page keeps answering.
import { Worker } from 'node:worker_threads'
import { logError } from './safe-file.js'

let last = Promise.resolve()
let open = 0
export const isCardBusy = () => open > 0

const inThread = (file, job) => new Promise((done, failed) => {
  const worker = new Worker(file, { workerData: job, execArgv: [] })
  worker.once('error', failed)
  worker.once('exit', (code) => code ? failed(new Error(`the copying stopped (${code})`)) : done())
})

// what: 'update' (finished tracks), 'pick' (tracks the user picked) or 'remove' (scripts that are gone). Never fails: a card problem is logged.
export function cardWork(what, items, file = new URL('./card-thread.js', import.meta.url)) {
  if (!items.length) return last
  open++
  // Only what the job needs. A thread cannot take everything along.
  const job = { cardJob: what, items: items.map(({ document, name, voice }) => ({ document, name, voice })) }
  return last = last.then(() => inThread(file, job))
    .catch((error) => { logError(`The SD card was not updated: ${error.message}`); console.error(`The SD card was not updated: ${error.message}`) })
    .finally(() => { open-- })
}
