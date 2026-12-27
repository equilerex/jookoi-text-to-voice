// Tracks the checks doubt: output/review.json. The user listens and decides. Nothing doubtful is thrown away by itself.
// open: waits for the user. kept: the user said it is fine, so it is not asked again until the track changes.
import { existsSync, statSync } from 'node:fs'
import { reviewFile } from './paths.js'
import { readJson, writeSafely } from './safe-file.js'

export const reviewId = ({ document, name, voice }) => `${document}/${name}/${voice}`

export function createReview(file = reviewFile) {
  let [seen, entries] = [undefined, []]
  // Another window may have written it.
  const read = () => {
    const changed = existsSync(file) ? statSync(file).mtimeMs : 0
    if (changed !== seen) [seen, entries] = [changed, readJson(file, [])]
    return entries
  }
  const write = (list) => { writeSafely(file, JSON.stringify(list, null, 1)); seen = undefined }
  const without = (ids) => read().filter((entry) => !ids.includes(entry.id))
  const open = () => read().filter(({ state }) => state === 'open')
  return {
    open,
    isOpen: (item) => open().some(({ id }) => id === reviewId(item)),
    // A new track replaces what was said about the one before it. Without a problem there is nothing to decide.
    judge({ document, name, title, voice, track, problem }) {
      const id = reviewId({ document, name, voice })
      if (!problem && !read().some((entry) => entry.id === id)) return
      write([...without([id]), ...(problem ? [{ id, document, name, title, voice, track, problem, state: 'open' }] : [])])
    },
    // Tracks from before there was a review. One that was decided on stays decided.
    addEarlier(found) {
      const known = new Set(read().map(({ id, track }) => `${id} ${track.made}`))
      const added = found.filter((item) => !known.has(`${reviewId(item)} ${item.track.made}`)).map((item) => ({ id: reviewId(item), ...item, state: 'open' }))
      if (added.length) write([...without(added.map(({ id }) => id)), ...added])
      return added.length
    },
    // Both return the entries they changed.
    keep(ids) {
      const chosen = open().filter(({ id }) => ids.includes(id))
      if (chosen.length) write(read().map((entry) => chosen.includes(entry) ? { ...entry, state: 'kept' } : entry))
      return chosen
    },
    remove(ids) {
      const chosen = open().filter(({ id }) => ids.includes(id))
      if (chosen.length) write(without(chosen.map(({ id }) => id)))
      return chosen
    },
  }
}

export const review = createReview()
