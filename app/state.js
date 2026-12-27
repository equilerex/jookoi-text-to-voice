// Everything more than one view needs, and every action that talks to the workshop.
// The queue and the run belong to the workshop. The page only shows status, it never keeps its own copy.
import { computed, markRaw, reactive, watch } from 'vue'
import { ask, readStored, writeStored } from './api.js'
import { POLL, STORED, validSpeed } from './config.js'
import { describeDocuments, findVariants, freeName, summarizeRun } from './scripts.js'

const emptyDraft = () => ({ name: '', group: '', voice: '', direction: '', text: '', from: '' })
const kept = readStored(STORED.view, {})

export const state = reactive({
  loaded: [], // the library as the workshop sent it
  readAt: 0, // when it was read
  voices: [],
  status: { job: { state: 'idle' } },
  now: Date.now(),
  error: '', // the last action that was refused
  offline: '', // the workshop does not answer

  open: kept.open ?? '', // the document that is shown
  bestOfThree: kept.bestOfThree ?? false,
  plan: { order: [], skipped: [], ...readStored(STORED.plan, {}) }, // the user's order of documents, and which are left out
  speed: validSpeed(readStored(STORED.speed, 1)), // of the player at the bottom
  keptBoth: readStored(STORED.keptBoth, []), // keys of variants the user wants to leave as they are
  draft: { ...emptyDraft(), ...readStored(STORED.draft, {}) }, // the text under Single run
  replaced: null, // the draft a copy took the place of
  playing: null, // { title, voice, file, made }

  job: computed(() => state.status.job),
  running: computed(() => state.job.state === 'running'),
  queue: computed(() => state.status.queue ?? []),
  review: computed(() => state.status.review ?? []),
  run: computed(() => summarizeRun(state.job, state.now)),
  // Another window makes tracks. The queue cannot be changed until it is finished.
  busyWith: computed(() => state.status.busyWith),
  canMake: computed(() => !state.busyWith && !(state.running && (!state.job.items || state.job.stopping))),
  documents: computed(() => describeDocuments(state.loaded, {
    items: Object.values(state.job.items ?? {}), running: state.running, review: state.review, readAt: state.readAt,
  })),
  variants: computed(() => findVariants(state.loaded).map((variant) => ({ ...variant, keptBoth: state.keptBoth.includes(variant.key) }))),
})

watch(() => ({ open: state.open, bestOfThree: state.bestOfThree }), (view) => writeStored(STORED.view, view))
watch(() => state.plan, (plan) => writeStored(STORED.plan, plan))
watch(() => state.speed, (speed) => writeStored(STORED.speed, speed))
watch(() => state.keptBoth, (keys) => writeStored(STORED.keptBoth, keys))
watch(() => state.draft, (draft) => writeStored(STORED.draft, draft))
// Tracks finish while the run goes on. The list on disk is read again when it ends.
watch(() => state.job.state, () => loadLibrary())

// Returns whether it worked. What went wrong shows at the top of the page.
async function attempt(action) {
  state.error = ''
  try { await action(); return true } catch (error) { state.error = error.message; return false }
}
const send = (path, body = {}) => attempt(async () => { state.status = await ask(path, body) })

function showLibrary(documents) {
  // The page files update at once, a running app only after a restart.
  if (documents.some(({ scripts }) => scripts.some(({ versions }) => !versions))) throw new Error('The app is older than this page. Stop it and run "npm run app" again, then reload.')
  state.loaded = markRaw(documents.map((one) => ({ ...one, scripts: one.scripts.map((script) => ({ ...script, document: one.document })) })))
  if (!documents.some(({ document }) => document === state.open)) state.open = (documents.find(({ scripts }) => scripts.length > 1) ?? documents[0])?.document ?? ''
}
async function loadLibrary() {
  const readAt = Date.now()
  try { showLibrary(await ask('/api/library')); state.readAt = readAt } catch (error) { state.error = error.message }
}
export const tidy = (document) => attempt(async () => showLibrary(await ask('/api/tidy', { document })))

// scripts: what the page describes in state.documents. The workshop gets only what it needs to find them.
const asRequest = (scripts) => ({ scripts: scripts.map(({ document, name, voice }) => ({ document, name, voice })), bestOfThree: state.bestOfThree })
const idsOf = (entries) => ({ ids: entries.map(({ id }) => id) })

export const makeScripts = (scripts) => send('/api/batch', asRequest(scripts))
export const queueScripts = (scripts) => send('/api/queue/add', asRequest(scripts))
export const makeQueue = () => send('/api/queue/make')
export const removeFromQueue = (items) => send('/api/queue/remove', idsOf(items))
export const stopRun = () => send('/api/batch/stop')

async function decide(path, body) {
  const worked = await send(path, body)
  if (worked) await loadLibrary()
  return worked
}
export const keepTracks = (entries) => decide('/api/review/keep', idsOf(entries))
export const throwAwayTracks = (entries, again) => decide('/api/review/throw', { ...idsOf(entries), again })
export const deleteScripts = (scripts) => decide('/api/scripts/delete', { scripts: scripts.map(({ document, name }) => ({ document, name })) })
// picks: [{ keep, drop }] with recordings of findVariants. The workshop puts the one that stays in the main document and on the card.
const asRecording = ({ document, name, voice }) => ({ document, name, voice })
export const pickVariants = (picks) => decide('/api/variants/pick', { picks: picks.map(({ keep, drop }) => ({ ...(keep && { keep: asRecording(keep) }), drop: drop.map(asRecording) })) })
export function keepBoth(variants, wanted) {
  const keys = variants.map(({ key }) => key)
  const known = new Set(state.variants.map(({ key }) => key)) // forgets what is gone
  state.keptBoth = [...state.keptBoth.filter((key) => known.has(key) && !keys.includes(key)), ...(wanted ? keys : [])]
}
export const makeDraft = (later) => decide('/api/single', { ...state.draft, bestOfThree: state.bestOfThree, later })

export const play = (title, voice, { file, made, onCard }) => { state.playing = { title, voice, file, made, onCard } }

// Opens a copy of a script under Single run. The script itself is not changed.
let copied = ''
export function copyToDraft({ title, group, voice, direction, text, document }) {
  const changed = state.draft.text.trim() && JSON.stringify(state.draft) !== copied
  state.replaced = changed ? state.draft : null
  state.draft = { name: freeName(title, state.loaded), group, voice, direction, text, from: `${document} / ${title}` }
  copied = JSON.stringify(state.draft)
  location.hash = 'single'
}
export function restoreDraft() { state.draft = state.replaced; state.replaced = null }

async function watchStatus() {
  try {
    state.status = await ask('/api/status')
    state.now = Date.now()
    state.offline = ''
  } catch (error) { state.offline = error.message }
  setTimeout(watchStatus, state.running ? POLL.running : POLL.idle)
}
export async function start() {
  loadLibrary()
  watchStatus()
  await attempt(async () => { state.voices = (await ask('/api/options')).voices.map(({ name }) => name) })
}
