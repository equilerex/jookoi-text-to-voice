import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { keepFresh } from './keep-fresh.js'

test('a change in the code starts the page again, but only after the run has ended', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'fresh-'))
  const code = join(folder, 'src')
  mkdirSync(code)
  const [log, busy, program] = ['log', 'busy', 'page.mjs'].map((name) => join(folder, name))
  // Notes each start. The second start ends the test by leaving normally.
  writeFileSync(program, `
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { serveFresh } from ${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'keep-fresh.js')).href)}
appendFileSync(${JSON.stringify(log)}, existsSync(${JSON.stringify(busy)}) ? 'busy ' : 'free ')
if (readFileSync(${JSON.stringify(log)}, 'utf8').trim().split(' ').length > 1) process.exit(0)
serveFresh(() => existsSync(${JSON.stringify(busy)}))
`)
  try {
    writeFileSync(busy, '')
    const code0 = await keepFresh({ program, folder: code, settledAfter: 50, onReady() {
      writeFileSync(join(code, 'changed.js'), '')
      setTimeout(() => rmSync(busy), 1000)
    } })
    assert.equal(code0, 0)
    assert.equal(readFileSync(log, 'utf8'), 'busy free ')
    assert.ok(!existsSync(busy))
  } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
})
