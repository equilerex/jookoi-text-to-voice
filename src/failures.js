// Every take that was not good and every script that could not be made, with the reason: output/failures.jsonl. Read it with: npm run failures
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { failureLog } from './paths.js'

// A log that cannot be written must not end a run.
export function logFailures(entries, file = failureLog) {
  if (!entries.length) return
  try {
    mkdirSync(dirname(file), { recursive: true })
    appendFileSync(file, entries.map((entry) => `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`).join(''))
  } catch (error) { console.error(`The failure was not logged: ${error.message}`) }
}

export const logFailedScript = ({ document, name, voice }, error) => logFailures([{ kind: 'script', script: `${document}/${name}`, voice, reason: 'not made', detail: error.message }])

export function readFailures(file = failureLog) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').flatMap((line) => { try { return [JSON.parse(line)] } catch { return [] } })
}

// Counts per voice and reason, most first, then the latest ones.
export function summarizeFailures(entries, latest = 15) {
  if (!entries.length) return 'No failures logged'
  const counts = [...Map.groupBy(entries, ({ voice, reason }) => `${(voice || 'no voice').padEnd(10)} ${reason}`)].sort((a, b) => b[1].length - a[1].length)
  const lines = entries.slice(-latest).map(({ at, script, take, reason, detail }) => `${at.slice(0, 16).replace('T', ' ')}  ${script}${take ? `, take ${take}` : ''}: ${reason}. ${detail}`)
  return [...counts.map(([what, list]) => `${String(list.length).padStart(5)}  ${what}`), '', `The latest ${lines.length}:`, ...lines].join('\n')
}
