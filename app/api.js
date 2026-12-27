// Talking to the workshop (src/app-server.js), and to the browser's own store.
export async function ask(path, body) {
  const response = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('The workshop is not running. Start it with: npm run app') })
  // The page files update at once, a running app only after a restart.
  if (response.status === 405) throw new Error('The running app is older than this page. Press Stop now if a run is going, close the app with Ctrl+C and start it again with: npm run app. The queue is kept')
  const text = await response.text()
  let answer = null
  try { answer = text ? JSON.parse(text) : null } catch { /* non-JSON error body */ }
  if (!response.ok) throw new Error(answer?.error || text || `Request failed (${response.status})`)
  return answer
}

export const audioUrl = ({ file, made, onCard }) => `/${onCard ? 'card' : 'audio'}/${file.split(/[\\/]/).map(encodeURIComponent).join('/')}?v=${made}`

// A broken or full store must not stop the page.
export function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
export function writeStored(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* the page works without it */ }
}
