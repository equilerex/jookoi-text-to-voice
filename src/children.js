// The programs this tool started (voice engine, uv, nvidia-smi), so that a stop ends them at once and nothing is left running.
const children = new Set()
let stopped = false

export class Stopped extends Error { constructor() { super('Stopped') } }
export const isStopped = () => stopped
export const allowPrograms = () => { stopped = false }

export function track(child) {
  children.add(child)
  child.once('close', () => children.delete(child))
  return child
}

// Ends what runs now, and refuses new programs until allowPrograms.
export function stopPrograms() {
  stopped = true
  children.forEach((child) => child.kill())
}

// Without this, Ctrl+C or closing the window ends Node but leaves the voice engine on the graphics card.
export function stopWithTerminal() {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => { stopPrograms(); process.exit(130) })
}
