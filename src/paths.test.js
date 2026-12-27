import assert from 'node:assert/strict'
import { join } from 'node:path'
import test from 'node:test'
import { outputFolder, trackNameOfFile, workFolder } from './paths.js'

test('a track has the same name in the records before and after output/work/ existed', () => {
  const name = 'Main/Groups/1. Kettle.wav'
  assert.equal(trackNameOfFile(join(workFolder, name)), name)
  assert.equal(trackNameOfFile(join(outputFolder, name).replaceAll('\\', '/')), name)
})
