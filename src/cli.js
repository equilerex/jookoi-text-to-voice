import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { createApp } from './app-server.js'
import { readWav } from './audio.js'
import { copyToCard, readCardSettings } from './card.js'
import { stopWithTerminal } from './children.js'
import { designVoice } from './design-voice.js'
import { chooseScripts, findScripts } from './document.js'
import { fold, planFold } from './fold.js'
import { onGraphicsCard } from './graphics-card.js'
import { deletedScripts, documentFile, indexCard, library, listDocuments, madeIn, ownVoice, planCardFor, prepareItem, recordMissing, renderGroup, reviewEarlier, scriptsOf } from './library.js'
import { keepFresh, serveFresh } from './keep-fresh.js'
import { buildListen, LISTEN_ADDRESS, listenFolder } from './listen.js'
import { makeVoice } from './make-voice.js'
import { menu } from './menu.js'
import { cardIndexFile, cardLogFile, cardSettingsFile, engineProgram, generatedFile, lockFile, models, narrationsFolder, root, telemetryFolder, trackNameOfFile, workFolder } from './paths.js'
import { duration } from './progress.js'
import { readPassage } from './passage.js'
import { privateFiles } from './private-files.js'
import { createQueue } from './queue.js'
import { checkRoom } from './room.js'
import { splitVoices } from './split-voices.js'
import { currentRun } from './run-lock.js'
import { logFailedScript, readFailures, summarizeFailures } from './failures.js'
import { logError } from './safe-file.js'
import { review } from './review.js'
import { summarizeFile } from './telemetry.js'
import { formatProblems, tidyFile } from './tidy.js'
import { isBusy } from './workshop.js'
import { hasRecording, listVoices, loadVoice } from './voice.js'

const PAGE_PORT = 4321
const show = (path) => relative(root, path).replaceAll('\\', '/')

function cleanName(value, usage) {
  const name = basename(value ?? '').replace(/\.md$/i, '')
  if (!name) throw new Error(`Usage: ${usage}`)
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) throw new Error(`"${name}" is not a usable name. Use letters, digits, spaces, - and _`)
  return name
}

function findDocument(value, usage) {
  const name = cleanName(value, usage)
  if (!existsSync(documentFile(name))) throw new Error(`narrations/${name}.md does not exist. Create it, or run: npm run new ${name}`)
  return { name, scripts: scriptsOf(name) }
}

// The same queue as the page, without a file: running the command again continues where it stopped.
async function makeTracks(name, scripts, again = false) {
  const started = Date.now()
  const warning = checkRoom()
  if (warning) console.warn(`Warning: ${warning}`)
  const queue = createQueue({ prepare: prepareItem, render: renderGroup, onFailed: (item, error) => { logError(`${item.title}: ${error.message}`); logFailedScript(item, error) } })
  queue.start(scripts.map((script) => ({ document: name, name: script.name, title: script.title, voice: ownVoice(script.source), again })))
  await onGraphicsCard(`narrate ${name}`, () => queue.run())
  const items = queue.items()
  const made = items.filter(({ state }) => state === 'done')
  console.log(`\n${made.length} of ${items.length} made in ${duration((Date.now() - started) / 1000)}, in ${show(join(workFolder, name))}/. Good ones go to output/audio/`)
  const doubtful = items.flatMap(({ title, state, error, problem }) => state !== 'done' ? [`${title}: ${error}`] : problem ? [`${title}: ${problem}`] : [])
  if (doubtful.length) console.log(`\nNeeds a look:\n${doubtful.map((line) => `- ${line}`).join('\n')}`)
  if (made.length < items.length) process.exitCode = 1
}

const commands = {
  // "quiet" does not open the browser.
  async app(quiet) {
    const address = `http://localhost:${PAGE_PORT}`
    process.exitCode = await keepFresh({ onReady() {
      console.log(`The page is at ${address}\nKeep this window open. Stop with Ctrl+C. It starts again by itself when the code changes`)
      if (quiet !== 'quiet') spawn('explorer.exe', [address], { detached: true, stdio: 'ignore' }).unref()
    } })
  },

  // The page itself. "app" starts it and keeps it up to date.
  async serve() {
    const address = `http://localhost:${PAGE_PORT}`
    const server = createApp(PAGE_PORT)
    await new Promise((done, fail) => server.once('error', (error) => fail(error.code === 'EADDRINUSE' ? new Error(`The page is already open at ${address}`) : error)).listen(PAGE_PORT, '127.0.0.1', done))
    serveFresh(isBusy)
    const doubtful = reviewEarlier()
    if (doubtful) console.log(`${doubtful} earlier ${doubtful > 1 ? 'tracks wait' : 'track waits'} for your review on the page`)
  },

  async narrate(value, title, count) {
    const { name, scripts } = findDocument(value, 'npm run narrate <document> [title, or next <number>]')
    const chosen = chooseScripts(scripts, title, count, madeIn(name))
    if (!chosen.length) return console.log('Nothing left: every script that is not cut off has a track')
    await makeTracks(name, chosen)
  },

  async redo(value, title) {
    const usage = 'npm run redo <document> [title]'
    const { name, scripts } = findDocument(value, usage)
    if (scripts.length > 1 && !title) throw new Error(`Usage: ${usage}. ${name} holds ${scripts.length} scripts, so name one`)
    const found = findScripts(scripts, title)
    if (found.length > 1) throw new Error(`"${title}" fits ${found.length} titles: ${found.map((script) => script.title).join(', ')}`)
    await makeTracks(name, found, true)
  },

  titles(value) {
    const { name, scripts } = findDocument(value, 'npm run titles <document>')
    const isMade = madeIn(name)
    for (const script of scripts) console.log(`${(script.cutOff ? 'CUT OFF' : isMade(script) ? 'done' : '').padEnd(8)} ${script.title}`)
    console.log(`\n${scripts.length} scripts`)
  },

  // For a document that holds new versions of scripts in another one. The old tracks and takes are deleted.
  fold(value) {
    const { name, scripts } = findDocument(value, 'npm run fold <document>')
    const others = listDocuments().filter((document) => document !== name).flatMap((document) => scriptsOf(document).map((script) => ({ ...script, document })))
    const says = ({ source }) => { const { direction, text } = readPassage(source); return JSON.stringify([direction, text.replace(/\s+/g, ' '), ownVoice(source)]) }
    const moves = planFold(scripts, others, (a, b) => says(a) === says(b))
    const run = currentRun(lockFile)
    const touched = [name, ...moves.map(({ to }) => to.document)]
    if (run && (!run.what.startsWith('narrate ') || touched.some((document) => run.what === `narrate ${document}`))) throw new Error(`Tracks are being made now ("${run.what}"). Try again when that is finished`)
    recordMissing()
    fold(moves, generatedFile, trackNameOfFile)
    rmSync(documentFile(name))
    rmSync(join(workFolder, name), { recursive: true, force: true })
    console.log(`${moves.length} new tracks took the place of the old ones in ${[...new Set(moves.map(({ to }) => to.document))].join(', ')}. ${name} is gone`)
  },

  // Every new track is recorded when it is made. This adds the ones that are missing.
  texts() {
    const { added, unknown } = recordMissing()
    console.log(`${added} added to ${show(generatedFile)}`)
    if (unknown.length) console.log(`\nThe text of these tracks is not known, their document changed since:\n${unknown.map((file) => `- ${file}`).join('\n')}`)
  },

  // Builds the public page where people listen and vote, into the Hippie Safari site. That site publishes it.
  listen() {
    const { texts, published, without } = buildListen([...library(), { document: '', scripts: deletedScripts() }], review.isOpen)
    console.log(`${relative(dirname(root), listenFolder)} is ready: ${published} published clips, ${texts} texts${without ? `, ${without} clips without a text` : ''}`)
    console.log(`Commit and push it in that repository to update ${LISTEN_ADDRESS}`)
  },

  // Lists what would happen. "copy" does it.
  card(value, action) {
    const usage = 'npm run card <document> [copy]'
    if (action && action !== 'copy') throw new Error(`Usage: ${usage}`)
    const { name } = findDocument(value, usage)
    const settings = readCardSettings(cardSettingsFile)
    const steps = planCardFor(name, settings)
    for (const step of steps) console.log(`${step.state.padEnd(22)} ${step.name}${step.targets.length ? `  ->  ${step.targets.map((path) => relative(settings.folder, path).replaceAll('\\', '/')).join(', ')}` : ''}`)
    const counts = Object.entries(Object.groupBy(steps, ({ state }) => state)).map(([state, list]) => `${list.length} ${state}`)
    console.log(`\n${steps.length} scripts: ${counts.join(', ')}`)
    const waiting = review.open().filter(({ document }) => document === name).length
    if (waiting) console.log(`${waiting} more wait for the user's review on the page. They are copied when the user keeps them`)
    if (action === 'copy') {
      copyToCard(steps, settings, cardLogFile)
      indexCard(settings)
      console.log(`Copied to ${settings.folder}. Replaced clips are in output/replaced/, the log is ${show(cardLogFile)}`)
    } else if (steps.some(({ state }) => state === 'new' || state === 'replace')) console.log(`Nothing was copied. To copy: npm run card ${/\s/.test(name) ? `"${name}"` : name} copy`)
  },

  // Lists every clip on the card with its script, category, hours and events. Needed after clips were moved by hand.
  index() {
    const { clips, unknown } = indexCard()
    console.log(`${show(cardIndexFile)}: ${clips.filter(({ onCard }) => onCard).length} clips on the card, ${clips.filter(({ onCard }) => !onCard).length} that left it`)
    if (unknown.length) console.log(`\nNot in the card log, so their script is not known:\n${unknown.map((file) => `- ${file}`).join('\n')}`)
  },

  // Without a name, every document. Layout is fixed, the rest is listed.
  tidy(value) {
    const names = value ? [findDocument(value, 'npm run tidy [document]').name] : listDocuments()
    for (const name of names) {
      const changed = tidyFile(documentFile(name))
      const problems = formatProblems(readFileSync(documentFile(name), 'utf8'))
      if (changed || problems.length) console.log(`\n${name}${changed ? ': layout cleaned, original in narrations/.before-cleanup/' : ''}`)
      problems.forEach((problem) => console.log(`- ${problem}`))
    }
    console.log(`\n${names.length} checked`)
  },

  new(value) {
    const name = cleanName(value, 'npm run new <name>')
    const file = documentFile(name)
    if (existsSync(file)) throw new Error(`${show(file)} already exists`)
    mkdirSync(narrationsFolder, { recursive: true })
    writeFileSync(file, '[direction: What happens, and how the narrator feels about it.]\n\nWrite or paste your text here.\n\nLeave an empty line between paragraphs.\n')
    console.log(`Created ${show(file)}\nNext:   npm run narrate ${name}`)
  },

  play(value) {
    const { name, scripts } = findDocument(value, 'npm run play <document>')
    const file = scripts.length === 1 ? scripts[0].trackFile : join(workFolder, name)
    if (!existsSync(file)) throw new Error(`Nothing to play yet. Run: npm run narrate ${name}`)
    spawn('explorer.exe', [file], { detached: true, stdio: 'ignore' }).unref()
    console.log(`Opening ${show(file)}`)
  },

  // Why takes and scripts failed.
  failures() {
    console.log(summarizeFailures(readFailures()))
  },

  stats() {
    const files = existsSync(telemetryFolder) ? readdirSync(telemetryFolder).filter((name) => name.endsWith('.jsonl')).sort() : []
    if (!files.length) throw new Error('Nothing was measured yet. Every run is measured from now on')
    console.log(`${files.at(-1)}\n\n${summarizeFile(join(telemetryFolder, files.at(-1)))}`)
  },

  async split(source, out) {
    const usage = 'npm run split <file-or-folder> [out-folder]'
    if (!source) throw new Error(`Usage: ${usage}`)
    if (!existsSync(source)) throw new Error(`Cannot find ${source}. Usage: ${usage}`)
    await splitVoices(source, out)
  },

  // Recordings and notes, in a private git repository over the same folder.
  private(action = 'status', option) {
    const files = privateFiles()
    if (!Object.hasOwn(files, action)) throw new Error(`Usage: npm run private ${Object.keys(files).join('|')}`)
    console.log(files[action](option))
  },

  voices() {
    for (const name of listVoices()) {
      if (!hasRecording(name)) { console.log(`${name}: no recording yet. Run: npm run voice:make ${name} <recording.wav>`); continue }
      const { character, pace } = loadVoice(name).passage
      console.log(`${name}: ${[character, pace].filter(Boolean).join(' ')}`)
    }
  },

  async 'voice:make'(value, recording) {
    const usage = 'npm run voice:make <voice> <recording.wav>'
    const name = cleanName(value, usage)
    if (!recording) throw new Error(`Usage: ${usage}`)
    await onGraphicsCard(`voice:make ${name}`, () => makeVoice(name, recording))
    console.log(`Next: describe who speaks and the pace under "passage" in voices/${name}/voice.json`)
  },

  async 'voice:design'(value, description) {
    const usage = 'npm run voice:design <voice> "<description>"'
    const name = cleanName(value, usage)
    if (!description) throw new Error(`Usage: ${usage}`)
    await onGraphicsCard(`voice:design ${name}`, () => designVoice(name, description))
    console.log(`Voice "${name}" is ready`)
  },

  check() {
    const results = []
    const add = (label, state, detail) => results.push([state, label, detail])
    const gpu = spawnSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader'], { encoding: 'utf8' })
    add('GPU', gpu.status === 0 ? 'OK' : 'FAIL', gpu.stdout?.trim() || 'nvidia-smi not found')
    const engine = existsSync(engineProgram) && spawnSync(engineProgram, ['--version'], { cwd: dirname(engineProgram) }).status === 0
    add('Engine', engine ? 'OK' : 'FAIL', engine ? show(engineProgram) : 'missing, or its CUDA files are missing. See "Set up" in README.md')
    for (const [label, { folder, url, neededFor }] of Object.entries(models)) {
      const file = existsSync(folder) && readdirSync(folder).find((name) => name.endsWith('.gguf'))
      add(`Model: ${label}`, file ? 'OK' : neededFor ? 'SKIP' : 'FAIL', file || `missing${neededFor ? `, only needed for ${neededFor}` : ''}. Put ${url} in ${show(folder)}/`)
    }
    const names = listVoices()
    if (!names.length) add('Voices', 'FAIL', 'none yet. See "Set up" in README.md')
    let effects = false
    if (names.length && !names.some((name) => hasRecording(name))) add('Voices', 'FAIL', 'none has a recording yet. See "Set up" in README.md')
    for (const name of names) {
      if (!hasRecording(name)) { add(`Voice: ${name}`, 'SKIP', `no recording yet. Run: npm run voice:make ${name} <recording.wav>`); continue }
      try {
        const { referencePath, passageEffect } = loadVoice(name)
        effects ||= Boolean(passageEffect)
        const { samples, rate } = readWav(referencePath)
        add(`Voice: ${name}`, 'OK', `${(samples.length / rate).toFixed(0)} s reference`)
      } catch (error) { add(`Voice: ${name}`, 'FAIL', error.message) }
    }
    const uv = spawnSync('uv', ['--version'], { encoding: 'utf8' })
    if (uv.status === 0) add('uv', 'OK', uv.stdout.trim())
    else add('uv', effects ? 'FAIL' : 'SKIP', 'missing, only needed for voices with "passageEffect". Install: winget install astral-sh.uv')
    for (const [state, label, detail] of results) console.log(`${state.padEnd(4)}  ${label}: ${detail}`)
    if (results.some(([state]) => state === 'FAIL')) process.exitCode = 1
  },
}

const [command, ...options] = process.argv.slice(2)
const wantsMenu = !command && process.stdin.isTTY && process.stdout.isTTY
if (!wantsMenu) stopWithTerminal()
try {
  if (wantsMenu) await menu()
  else if (!Object.hasOwn(commands, command ?? '')) throw new Error(`Commands: ${Object.keys(commands).join(', ')}`)
  else await commands[command](...options)
} catch (error) {
  console.error(`Error: ${error.message}`)
  if (['narrate', 'redo', 'voice:make', 'voice:design'].includes(command)) logError(error.stack)
  process.exitCode = 1
}
