// Files a crash must not leave half written.
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { errorLog } from './paths.js'

export function writeSafely(path, content) {
  const draft = `${path}.part`
  writeFileSync(draft, content)
  try { renameSync(draft, path) } catch { // Windows refuses while a player has the old file open
    copyFileSync(draft, path)
    rmSync(draft, { force: true })
  }
}

// An unreadable file is set aside, not deleted, and the fallback is used.
export function readJson(path, fallback) {
  if (!existsSync(path)) return fallback
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch {
    renameSync(path, `${path}.broken`)
    console.warn(`${path} could not be read. It was renamed to .broken`)
    return fallback
  }
}

export function logError(message) {
  mkdirSync(dirname(errorLog), { recursive: true })
  appendFileSync(errorLog, `\n${new Date().toLocaleString('en-GB')}  ${message}\n`)
}
