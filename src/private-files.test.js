import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { privateFiles } from './private-files.js'

const git = (cwd, ...args) => assert.equal(spawnSync('git', args, { cwd }).status, 0, args.join(' '))
const hasLfs = spawnSync('git', ['lfs', 'version']).status === 0

test('private files travel to another computer, the public ones do not', { skip: !hasLfs }, () => {
  const parent = mkdtempSync(join(tmpdir(), 'private-'))
  try {
    git(parent, 'init', '-q', '--bare', 'store.git')
    const computer = (name) => {
      const folder = join(parent, name)
      mkdirSync(join(folder, 'voices', 'one voice'), { recursive: true })
      git(folder, 'init', '-q')
      writeFileSync(join(folder, '.gitignore'), '.git-private/\n*.wav\nclip.json\n')
      writeFileSync(join(folder, 'voices', 'one voice', 'voice.json'), '{}')
      git(folder, 'add', '.')
      const files = privateFiles(folder)
      return { folder, files, file: (...path) => join(folder, 'voices', 'one voice', ...path) }
    }
    const store = join(parent, 'store.git')
    process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = 'Test'
    process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = 'test@example.com'
    const [first, second] = [computer('first'), computer('second')]
    assert.throws(() => first.files.sync(), /private setup/)

    writeFileSync(first.file('a [1].wav'), 'sound')
    for (let number = 0; number < 12; number++) writeFileSync(first.file(`${number}.wav`), `sound ${number}`)
    first.files.setup(store)
    assert.match(first.files.sync(), /13 private files/)

    assert.match(second.files.setup(store), /13 private files/)
    assert.equal(readFileSync(second.file('a [1].wav'), 'utf8'), 'sound')
    writeFileSync(second.file('clip.json'), '{"file":"0.wav"}\r\n')
    second.files.sync()
    first.files.sync()
    assert.equal(readFileSync(first.file('clip.json'), 'utf8'), '{"file":"0.wav"}\r\n')

    // A half empty folder never empties the store.
    for (let number = 0; number < 12; number++) rmSync(first.file(`${number}.wav`))
    assert.throws(() => first.files.sync(), /Nothing was changed/)
    assert.match(first.files.restore(), /12 files/)
    assert.equal(readFileSync(first.file('11.wav'), 'utf8'), 'sound 11')

    // An interrupted download leaves placeholders. It is reported, and restore goes on.
    const pointer = spawnSync('git', ['--git-dir', join(first.folder, '.git-private'), 'show', 'HEAD:voices/one voice/3.wav']).stdout
    assert.match(String(pointer), /git-lfs/)
    writeFileSync(first.file('3.wav'), pointer)
    first.files.restore()
    assert.equal(readFileSync(first.file('3.wav'), 'utf8'), 'sound 3')
    rmSync(join(first.folder, '.git-private', 'lfs', 'objects'), { recursive: true })
    writeFileSync(first.file('3.wav'), pointer)
    rmSync(join(store, 'lfs'), { recursive: true })
    assert.throws(() => first.files.restore(), /not complete/)
  } finally { rmSync(parent, { recursive: true, force: true }) }
})
