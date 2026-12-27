// Serves the page in app/ on this computer only.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'
import { readCardSettings } from './card.js'
import { library, tidyDocument } from './library.js'
import { cardSettingsFile, root, workFolder } from './paths.js'
import * as workshop from './workshop.js'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wav': 'audio/wav', '.woff2': 'font/woff2' }
const LARGEST_REQUEST = 1_000_000

const reads = { '/api/options': workshop.options, '/api/status': workshop.status, '/api/library': library }
const actions = {
  '/api/tidy': tidyDocument,
  '/api/batch': workshop.makeSelected,
  '/api/single': workshop.makeSingle,
  '/api/batch/stop': workshop.stopSelected,
  '/api/queue/make': workshop.makeQueue,
  '/api/queue/add': workshop.addToQueue,
  '/api/queue/remove': workshop.removeFromQueue,
  '/api/review/keep': workshop.keepTracks,
  '/api/review/throw': workshop.throwAwayTracks,
  '/api/variants/pick': workshop.pickVariants,
  '/api/scripts/delete': workshop.deleteSelected,
}

async function readBody(request) {
  let body = ''
  for await (const chunk of request.setEncoding('utf8')) {
    body += chunk
    if (body.length > LARGEST_REQUEST) throw new Error('This text is too long')
  }
  return JSON.parse(body)
}

// A file can vanish while it is sent, or the player can hang up. Neither may end the server.
const send = (stream, response) => pipeline(stream, response, () => {})

function sendFile(request, response, folder, path) {
  const file = resolve(folder, `.${sep}${path}`)
  if (!file.startsWith(folder + sep) || !TYPES[extname(file)] || !existsSync(file)) return response.writeHead(404).end('Not found')
  const { size } = statSync(file)
  const headers = { 'content-type': TYPES[extname(file)], 'accept-ranges': 'bytes', 'cache-control': 'no-cache' }
  const [, from, to] = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/) ?? []
  if (from === undefined) {
    response.writeHead(200, { ...headers, 'content-length': size })
    return send(createReadStream(file), response)
  }
  const [start, end] = [Number(from), Math.min(to ? Number(to) : size - 1, size - 1)] // lets the player jump
  if (start > end) return response.writeHead(416, { 'content-range': `bytes */${size}` }).end()
  response.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` })
  send(createReadStream(file, { start, end }), response)
}

export function createApp(port) {
  const own = [`127.0.0.1:${port}`, `localhost:${port}`]
  return createServer(async (request, response) => {
    const json = (code, value) => response.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    // Other websites open in the same browser must not be able to use this server.
    const { host, origin } = request.headers
    if (!own.includes(host) || (origin && !own.some((name) => origin === `http://${name}`))) return response.writeHead(403).end()
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      if (request.method === 'GET' && Object.hasOwn(reads, path)) return json(200, await reads[path]())
      if (request.method === 'POST' && Object.hasOwn(actions, path)) {
        if (request.headers['content-type'] !== 'application/json') return response.writeHead(415).end()
        return json(200, await actions[path](await readBody(request)))
      }
      if (request.method !== 'GET') return response.writeHead(405).end()
      if (path.startsWith('/card/')) return sendFile(request, response, resolve(readCardSettings(cardSettingsFile).folder), path.slice(6))
      if (path.startsWith('/audio/')) return sendFile(request, response, workFolder, path.slice(7))
      return sendFile(request, response, join(root, 'app'), path === '/' ? 'index.html' : path.slice(1))
    } catch (error) {
      console.error(`${request.url}: ${error.message}`)
      if (response.headersSent) response.destroy()
      else json(400, { error: error.message })
    }
  })
}
