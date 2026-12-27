import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitVoices } from './split-voices.js'

test('split needs a file or a folder', async () => {
  await assert.rejects(splitVoices(), /Usage: npm run split/)
})
