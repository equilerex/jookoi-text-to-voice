// Two runs at once share the graphics card, make the same files and nearly stall, so only one may run.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const isAlive = (pid) => { try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' } }
const engineIsBusy = () => /audiocpp_cli/i.test(spawnSync('tasklist', ['/FI', 'IMAGENAME eq audiocpp_cli.exe', '/NH'], { encoding: 'utf8' }).stdout ?? '')

// The run that holds the graphics card now, if there is one.
export function currentRun(file) {
  if (!existsSync(file)) return undefined
  try {
    const run = JSON.parse(readFileSync(file, 'utf8'))
    return isAlive(run.pid) ? run : undefined
  } catch { return undefined } // left half written by a crash
}

export function lockRun(file, what, engineBusy = engineIsBusy) {
  const other = currentRun(file)
  if (other) {
    throw new Error(`Already running since ${other.since}: ${other.what} (process ${other.pid}). Wait for it, or stop it with Ctrl+C in its terminal. If nothing is running, delete ${file}`)
  }
  if (engineBusy()) throw new Error('The voice engine is already busy in another terminal. Wait for it, or stop it there with Ctrl+C')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify({ pid: process.pid, what, since: new Date().toLocaleTimeString('en-GB') }))
  const unlock = () => { process.off('exit', unlock); rmSync(file, { force: true }) }
  process.once('exit', unlock)
  return unlock
}
