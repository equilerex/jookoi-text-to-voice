// Single runs: a text written or changed on the page. Each one is added to narrations/Single runs.md under a name of its own.
// The script it came from stays as it is.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cleanTitle, splitDocument } from './document.js'
import { readPassage } from './passage.js'
import { writeSafely } from './safe-file.js'

export const SINGLE_RUNS = 'Single runs'
const words = (text) => text.replace(/\s+/g, ' ').trim()

// isTaken(name) tells whether a track of that name exists. Returns { name, undo }.
export function addSingleRun(file, { name, group, voice, direction = '', text, from = '' }, isTaken = () => false) {
  const title = words(String(name ?? ''))
  if (!title) throw new Error('Give it a name. It becomes the file name')
  if (cleanTitle(title) !== title) throw new Error(`"${title}" cannot be a file name. Leave out < > : " / \\ | ? * and a dot at the end, at most 100 characters`)
  if (!voice) throw new Error('Choose a voice')
  const before = existsSync(file) ? readFileSync(file, 'utf8') : undefined
  const known = before ? splitDocument(before, true) : []
  if (known.some((script) => script.name.toLowerCase() === title.toLowerCase()) || isTaken(title)) throw new Error(`"${title}" is already used. Choose another name`)

  const scene = words(direction)
  const body = String(text ?? '').replace(/\r\n/g, '\n').trim()
  const notes = [`// Voice: ${voice}`, ...(from ? [`// From: ${words(from)}`] : [])].join('\n')
  const section = `# ${cleanTitle(words(group || '')) || 'other'}\n\n## ${title}\n\n${notes}\n\n${scene ? `[direction: ${scene}]\n\n` : ''}${body}\n`

  // Read back the way it will be read when it is made, so nothing is lost or added on the way.
  const [script, ...more] = splitDocument(section, true)
  if (!script) throw new Error('Write a text first')
  const read = readPassage(script.source)
  if (more.length || script.name !== title || words(read.text) !== words(body) || read.direction !== scene) throw new Error('Some of this would not be spoken as written. Leave out headings (#), notes (//), * and separator lines')
  if (script.cutOff) throw new Error(`The text is cut off at "${script.cutOff.slice(-40)}"`)

  writeSafely(file, before === undefined ? section : `${before.trimEnd()}\n\n${section}`)
  return { name: script.name, undo: () => before === undefined ? rmSync(file, { force: true }) : writeFileSync(file, before) }
}
