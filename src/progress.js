// Shows how far a long step is: one line that updates in place, or one line a minute when the output goes to a file.
export const duration = (seconds) => {
  if (seconds < 90) return `${Math.round(seconds)} s`
  const minutes = Math.round(seconds / 60)
  return minutes < 90 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

// first: when the first one was finished. It includes loading the model, so it says nothing about the pace.
export function progressText(label, done, total, seconds, first = 0) {
  const filled = Math.round((done / total) * 20)
  const pace = !done ? ', loading the model' : first && done === 1 ? '' : `, about ${duration(((seconds - first) / (done - (first ? 1 : 0))) * (total - done))} left`
  return `${label} [${'#'.repeat(filled)}${'.'.repeat(20 - filled)}] ${done}/${total}${done === total ? `, ${duration(seconds)}` : pace}`
}

// Called with { label, done, total } on every change. The page uses it to show the same progress.
export const progressListeners = new Set()
const tell = (state) => progressListeners.forEach((listener) => listener(state))

export function announce(label) {
  console.log(label)
  tell({ label })
}

export function showProgress(label, total, stream = process.stdout) {
  const started = Date.now()
  let done = 0
  let first = 0
  let lastPrinted = 0
  const draw = (force) => {
    const text = progressText(label, done, total, (Date.now() - started) / 1000, first)
    if (stream.isTTY) stream.write(`\r\x1b[2K${text}`)
    else if (force || Date.now() - lastPrinted > 60_000) { stream.write(`${text}\n`); lastPrinted = Date.now() }
  }
  draw(true)
  tell({ label, done, total })
  const timer = setInterval(draw, 1000)
  return {
    advance() { done++; first ||= (Date.now() - started) / 1000; tell({ label, done, total }) },
    end() { clearInterval(timer); draw(true); if (stream.isTTY) stream.write('\n') },
  }
}
