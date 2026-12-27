// Folds a finished regeneration document into the main one: its tracks and takes replace the old ones, then the document goes away.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { moveRecord } from './generated.js'

const VOICES = 'voices' // takes in other voices stay where they are

// scripts: the finished document. others: the scripts of every other document. sameText(a, b) compares what two scripts say, in which voice.
// Throws before anything is touched, unless every script is made and has exactly one place to go.
export function planFold(scripts, others, sameText) {
  const problems = []
  const moves = scripts.map((script) => {
    const targets = others.filter((other) => other.name === script.name && sameText(other, script))
    if (!existsSync(script.trackFile)) problems.push(`${script.title}: not made yet`)
    else if (targets.length !== 1) problems.push(`${script.title}: ${targets.length ? 'the same text is in several documents' : 'no other document has this text'}`)
    else if (existsSync(join(script.folder, VOICES))) problems.push(`${script.title}: it is also made in other voices`)
    return { from: script, to: targets[0] }
  })
  if (problems.length) throw new Error(`Nothing was changed.\n${problems.map((problem) => `- ${problem}`).join('\n')}`)
  return moves
}

export function fold(moves, recordFile, trackName) {
  for (const { from, to } of moves) {
    if (existsSync(from.folder)) {
      mkdirSync(to.folder, { recursive: true })
      for (const name of readdirSync(to.folder)) if (name !== VOICES) rmSync(join(to.folder, name), { recursive: true, force: true })
      for (const name of readdirSync(from.folder)) renameSync(join(from.folder, name), join(to.folder, name))
    }
    mkdirSync(dirname(to.trackFile), { recursive: true })
    rmSync(to.trackFile, { force: true })
    renameSync(from.trackFile, to.trackFile)
    moveRecord(recordFile, trackName(from.trackFile), trackName(to.trackFile))
  }
}
