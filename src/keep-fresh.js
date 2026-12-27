// Keeps the page running and starts it again when a file in src/ changes, but never during a run.
import { fork } from 'node:child_process'
import { watch } from 'node:fs'
import { join } from 'node:path'
import { stopPrograms, track } from './children.js'
import { root } from './paths.js'

const RESTART = 75
const SETTLED_AFTER = 1500 // editors and agents save several files in a row
const isCode = (file) => !file || (/\.js$/.test(file) && !/\.test\.js$/.test(file))

// Runs "node src/cli.js serve" and starts it again when asked. onReady is called once.
export function keepFresh({ program = join(root, 'src/cli.js'), folder = join(root, 'src'), settledAfter = SETTLED_AFTER, onReady = () => {} } = {}) {
  return new Promise((done) => {
    let [server, wasReady, timer] = [undefined, false, undefined]
    const start = () => {
      const mine = server = track(fork(program, ['serve']))
      mine.on('message', (message) => { if (message === 'ready' && !wasReady) { wasReady = true; onReady() } })
      mine.on('close', (code) => {
        if (server !== mine) return
        server = undefined
        if (code === RESTART) { console.log('The code changed, the page was started again'); return start() }
        if (!wasReady || !code) return end(code ?? 0)
        console.error('The page stopped. It starts again when a file in src/ changes')
      })
    }
    const watcher = watch(folder, (_, file) => {
      if (!isCode(file)) return
      clearTimeout(timer)
      timer = setTimeout(() => { if (server) server.send('changed', () => {}); else start() }, settledAfter)
    })
    const end = (code) => { clearTimeout(timer); watcher.close(); done(code) }
    start()
  })
}

// The page's side: tells that it is up, and leaves when the code changed and nothing is being made.
export function serveFresh(isBusy, leave = (code) => process.exit(code)) {
  process.on('message', (message) => {
    if (message !== 'changed') return
    if (isBusy()) console.log('The code changed. The page starts again after this run')
    const timer = setInterval(() => { if (!isBusy()) { clearInterval(timer); leave(RESTART) } }, 300)
  })
  process.on('disconnect', () => { stopPrograms(); leave(0) }) // the terminal is gone
  process.send?.('ready')
}
