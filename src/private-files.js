// Recordings and private notes in a second, private git repository, laid over the same folder.
// It holds exactly what .gitignore keeps out of the public one, in the folders below. Its own data is in .git-private/.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './paths.js'

export const FOLDERS = ['voices', 'narrations', '_jookoi-architecture', '_jookoi-source']
const LEFT_OUT = ['_jookoi-architecture/samples/'] // large, and not needed to make audio
const MANY = 10 // this many files gone at once is more likely a half empty folder than a wish
const BRANCH = 'main'

// Without the skip, git asks for one recording after the other, which takes minutes. "lfs pull" fetches several at once.
const LATER = { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' }

function run(args, { cwd, input, env, quiet = true, mayFail = false }) {
  const result = spawnSync('git', args, { cwd, input, env, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', ...(quiet ? ['pipe', 'pipe'] : ['inherit', 'inherit'])], windowsHide: true })
  if (result.error) throw new Error(`git could not be started: ${result.error.message}`)
  const ok = result.status === 0 // null when git was killed
  if (!ok && !mayFail) throw new Error(`git ${args.find((arg) => !arg.startsWith('-'))} failed. ${(result.stderr ?? '').trim()}`)
  return { ok, text: result.stdout }
}

export function privateFiles(folder = root) {
  const gitFolder = join(folder, '.git-private')
  const open = (args, options = {}) => run([`--git-dir=${gitFolder}`, `--work-tree=${folder}`, '-c', 'core.quotepath=off', ...args], { cwd: folder, ...options })
  const names = (text) => text.split('\0').filter(Boolean)

  // What the public repository ignores in these folders.
  const wanted = () => names(run(['ls-files', '-z', '-o', '-i', '--exclude-standard', '--', ...FOLDERS], { cwd: folder }).text).filter((name) => !LEFT_OUT.some((start) => name.startsWith(start)))
  const kept = () => names(open(['ls-files', '-z']).text)
  const needsSetup = () => { if (!existsSync(join(gitFolder, 'HEAD'))) throw new Error('No private repository yet. Run: npm run private setup <address of your private repository>') }

  // Fetches the recordings that are still placeholders. Goes on where it was stopped.
  function fetchAudio() {
    try { open(['lfs', 'pull'], { quiet: false }) } catch { throw new Error('The recordings are not complete. To go on: npm run private restore') }
  }

  function commit(allowRemoval) {
    const now = wanted()
    const present = new Set(now)
    const gone = kept().filter((name) => !present.has(name))
    const missing = gone.filter((name) => !existsSync(join(folder, name)))
    if (missing.length > MANY && !allowRemoval) throw new Error(`${missing.length} private files are gone from this folder, like ${missing[0]}. Nothing was changed. To get them back: npm run private restore. If you removed them on purpose: npm run private sync removed`)
    if (now.length) open(['add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: now.map((name) => `:(literal)${name}`).join('\0') })
    if (gone.length) open(['rm', '-q', '--cached', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: gone.map((name) => `:(literal)${name}`).join('\0') })
    if (open(['diff', '--cached', '--quiet'], { mayFail: true }).ok) return 0
    const changed = names(open(['diff', '--cached', '--name-only', '-z']).text).length
    open(['commit', '-q', '-m', `Private files, ${new Date().toISOString().slice(0, 10)}`])
    return changed
  }
  const remoteHas = () => Boolean(open(['ls-remote', '--heads', 'origin', BRANCH]).text.trim())

  return {
    // Connects this folder. Files the repository already holds are put in place, never over a different one.
    setup(address) {
      if (!address) throw new Error('Usage: npm run private setup <address of your private repository>')
      if (existsSync(gitFolder)) throw new Error('This folder has a private repository already. Run: npm run private sync')
      if (!run(['lfs', 'version'], { cwd: folder, mayFail: true }).ok) throw new Error('Large recordings need Git LFS. Install it: winget install GitHub.GitLFS, or on Linux: sudo apt install git-lfs')
      try {
        run(['init', '-q', '--bare', `--initial-branch=${BRANCH}`, gitFolder], { cwd: folder })
        open(['config', 'core.bare', 'false'])
        // Read before .gitattributes, which belongs to the public repository.
        mkdirSync(join(gitFolder, 'info'), { recursive: true })
        writeFileSync(join(gitFolder, 'info', 'attributes'), '* -text\n*.wav filter=lfs diff=lfs merge=lfs -text\n*.mp3 filter=lfs diff=lfs merge=lfs -text\n')
        open(['lfs', 'install', '--local'])
        open(['remote', 'add', 'origin', address])
        if (!remoteHas()) return 'The private repository is empty. Fill it: npm run private sync'
        open(['fetch', '-q', 'origin', BRANCH], { quiet: false })
        open(['checkout', '-q', '-B', BRANCH, '--track', `origin/${BRANCH}`], { env: LATER })
      } catch (error) {
        rmSync(gitFolder, { recursive: true, force: true })
        throw error
      }
      fetchAudio()
      return `${kept().length} private files are in place`
    },
    // Saves what changed here, takes what changed elsewhere, sends the result.
    sync(option) {
      needsSetup()
      if (option && option !== 'removed') throw new Error('Usage: npm run private sync [removed]')
      const changed = commit(option === 'removed')
      if (remoteHas()) {
        open(['fetch', '-q', 'origin', BRANCH], { quiet: false })
        const merged = open(['merge', '-q', '--no-edit', `origin/${BRANCH}`], { env: LATER, mayFail: true })
        if (!merged.ok) {
          open(['merge', '--abort'], { mayFail: true })
          throw new Error(`The same private file changed here and elsewhere. Your version is saved in .git-private and nothing was sent. ${merged.text.trim()}`)
        }
        fetchAudio()
      }
      open(['push', '-q', '-u', 'origin', BRANCH], { quiet: false })
      return `${changed} changed here, ${kept().length} private files in sync`
    },
    // Puts back every private file that is missing. Changed files stay as they are.
    restore() {
      needsSetup()
      const missing = kept().filter((name) => !existsSync(join(folder, name)))
      if (missing.length) open(['checkout', 'HEAD', '--pathspec-from-file=-', '--pathspec-file-nul'], { env: LATER, input: missing.map((name) => `:(literal)${name}`).join('\0') })
      fetchAudio()
      return `${missing.length} files were put back`
    },
    status() {
      needsSetup()
      const present = wanted()
      const known = new Set(kept())
      const changed = names(open(['diff', '--name-only', '-z']).text)
      const missing = [...known].filter((name) => !existsSync(join(folder, name)))
      return `${known.size} private files. Not saved yet: ${present.filter((name) => !known.has(name)).length} new, ${changed.length - missing.length} changed. Missing here: ${missing.length}`
    },
  }
}
