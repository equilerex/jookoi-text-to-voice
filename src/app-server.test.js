import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import test from 'node:test'
import { createApp } from './app-server.js'

test('the page is served, other sites and other files are refused, and a broken address does not end the server', async () => {
  const server = createApp(4399).listen(4399, '127.0.0.1')
  await once(server, 'listening')
  const get = (path, headers = {}, method = 'GET') => new Promise((resolve, reject) => request({ host: '127.0.0.1', port: 4399, path, method, headers }, (response) => { response.resume(); resolve(response.statusCode) }).on('error', reject).end())
  try {
    assert.equal(await get('/%'), 400)
    assert.equal(await get('/'), 200)
    assert.equal(await get('/', { host: 'evil.example' }), 403)
    assert.equal(await get('/api/batch', { origin: 'https://evil.example' }, 'POST'), 403)
    assert.equal(await get('/api/batch', {}, 'POST'), 415)
    assert.equal(await get('/audio/..%2f..%2fpackage.json'), 404)
    assert.equal(await get('/audio/..%5cvoices%5cowner%5creference.wav'), 404)
    assert.notEqual(await get('/card/..%2f..%2fREADME.md'), 200)
    assert.notEqual(await get('/card/..%5c..%5csafari-conf.json'), 200)
  } finally { server.close() }
})
