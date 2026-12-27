// What the page can do: hold a queue, make tracks from it, and tell how far they are.
import { cardWork, isCardBusy } from './card-work.js'
import { allowPrograms, stopPrograms } from './children.js'
import { logFailedScript } from './failures.js'
import { onGraphicsCard } from './graphics-card.js'
import { chosenScripts, documentFile, isTrackName, prepareItem, renderGroup, throwAwayTrack } from './library.js'
import { lockFile, queueFile } from './paths.js'
import { progressListeners } from './progress.js'
import { createQueue } from './queue.js'
import { deleteScripts, pickRecordings } from './remove.js'
import { review, reviewId } from './review.js'
import { checkRoom } from './room.js'
import { currentRun } from './run-lock.js'
import { logError } from './safe-file.js'
import { SINGLE_RUNS, addSingleRun } from './single.js'
import { hasRecording, listVoices, loadVoice } from './voice.js'

export const options = () => ({
  voices: listVoices().filter((name) => hasRecording(name)).flatMap((name) => { try { loadVoice(name); return [{ name }] } catch (error) { console.error(error.message); return [] } }),
})

function otherRun() {
  const run = currentRun(lockFile)
  return run && run.pid !== process.pid ? run : undefined
}

const queue = createQueue({
  file: queueFile, prepare: prepareItem, render: renderGroup, stopPrograms,
  busyElsewhere: () => Boolean(otherRun()), onFailed: (item, error) => { logError(`${item.title}: ${error.message}`); logFailedScript(item, error) },
})

let job = { state: 'idle' }
const isMaking = () => job.state === 'running'
export const isBusy = () => isMaking() || isCardBusy()
export function status() {
  const items = queue.items()
  return {
    job: job.batch ? { ...job, items: Object.fromEntries(items.filter(({ state }) => state !== 'held').map((item) => [item.id, item])) } : job,
    queue: items.filter(({ state }) => state === 'held' || (state === 'failed' && !queue.isRunning())),
    review: review.open(),
    busyWith: job.state === 'running' ? undefined : otherRun()?.what,
  }
}

// change puts scripts in the run. A run that is going takes them along, otherwise one starts.
function startQueue(change) {
  if (queue.isRunning()) {
    if (job.stopping) throw new Error('The run is stopping. Try again in a moment')
    change()
    return status()
  }
  if (job.state === 'running') throw new Error('The last run is still ending. Try again in a moment')
  const warning = checkRoom()
  change()
  const count = queue.items().filter(({ state }) => state === 'waiting').length
  const mine = job = { state: 'running', batch: true, warning, what: `${count} ${count > 1 ? 'tracks' : 'track'}`, label: 'Starting', started: Date.now() }
  const listen = (progress) => { Object.assign(mine, { done: undefined, total: undefined }, progress) }
  progressListeners.add(listen)
  allowPrograms()
  onGraphicsCard(mine.what, () => queue.run())
    .then(() => { mine.state = 'done' }, (error) => { console.error(error); Object.assign(mine, { state: 'failed', error: error.message }) })
    .finally(() => { progressListeners.delete(listen); queue.release() })
  return status()
}

const takesFor = (bestOfThree) => bestOfThree ? 3 : undefined
// Makes only these scripts. What is held in the queue stays there.
export const makeSelected = ({ scripts, bestOfThree }) => { const chosen = chosenScripts(scripts, takesFor(bestOfThree)); return startQueue(() => queue.start(chosen)) }
export const makeQueue = () => startQueue(() => queue.startHeld())
export const addToQueue = ({ scripts, bestOfThree }) => { queue.hold(chosenScripts(scripts, takesFor(bestOfThree))); return status() }
export const removeFromQueue = ({ ids }) => { queue.remove(Array.isArray(ids) ? ids : []); return status() }

const idsOf = ({ ids }) => {
  if (!Array.isArray(ids) || !ids.length) throw new Error('Select at least one track')
  return ids
}
// The user listened and wants these. They go to the card after the answer, so that the page does not wait.
export function keepTracks(request) {
  const kept = review.keep(idsOf(request))
  cardWork('update', kept)
  return status()
}
// again: the scripts are held in the queue for new takes.
export function throwAwayTracks({ again, ...request }) {
  const ids = idsOf(request)
  if (otherRun()) throw new Error('Another window is making tracks. Wait until it is finished')
  const making = new Set(queue.items().filter(({ state }) => state === 'making').map(({ id }) => id))
  const chosen = review.open().filter(({ id }) => ids.includes(id) && !making.has(id))
  if (again && chosen.length) queue.hold(chosenScripts(chosen))
  chosen.forEach(throwAwayTrack)
  review.remove(chosen.map(({ id }) => id))
  return status()
}

// The user picked between recordings of the same text. The card follows after the answer, so that the page does not wait.
const inRun = () => queue.items().filter(({ state }) => state === 'making' || state === 'waiting')
export function pickVariants({ picks }) {
  if (otherRun()) throw new Error('Another window is making tracks. Wait until it is finished')
  const ids = new Set(inRun().map(({ id }) => id))
  const kept = pickRecordings(picks, (recording) => ids.has(reviewId(recording)))
  cardWork('pick', kept)
  return status()
}

// Deletes scripts with their audio. What waits for them in the queue goes too.
export function deleteSelected({ scripts }) {
  if (otherRun()) throw new Error('Another window is making tracks. Wait until it is finished')
  const isOf = (item) => ({ document, name }) => item.document === document && item.name === name
  const gone = deleteScripts(scripts, (script) => inRun().some(isOf(script)))
  const waiting = queue.items().filter((item) => item.state !== 'done' && gone.some(isOf(item))).map(({ id }) => id)
  if (waiting.length) queue.remove(waiting)
  cardWork('remove', gone)
  return status()
}

// Saves a text from the page as a script of its own, then makes it, or holds it for later. When that is refused, nothing stays behind.
export function makeSingle({ bestOfThree, later, ...text }) {
  const { name, undo } = addSingleRun(documentFile(SINGLE_RUNS), text, isTrackName)
  const request = { scripts: [{ document: SINGLE_RUNS, name, voice: text.voice }], bestOfThree }
  try { return later ? addToQueue(request) : makeSelected(request) } catch (error) { undo(); throw error }
}

// Ends the recording now. Finished takes are kept, and what was not made goes back to the queue.
export function stopSelected() {
  if (queue.isRunning()) { job.stopping = true; queue.stop() }
  return status()
}
