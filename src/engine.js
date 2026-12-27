// Runs the local models through audio.cpp. Each call loads one model, handles a batch, and frees the GPU.
import { spawn } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { cutAtPauses, readWav, writeWav } from './audio.js'
import { Stopped, isStopped, track } from './children.js'
import { referenceTranscript, transcripts } from './reference-asr.js'
import { engineProgram, errorLog, models } from './paths.js'

const STUCK_AFTER = 5 * 60_000 // a take is about 25 s of work, loading a model under a minute

export function explainFailure(output) {
  if (/out of memory|failed to allocate|unable to allocate|insufficient memory/i.test(output)) return 'the graphics card ran out of memory. Close other programs that use it (games, video editors, Ollama), then run the same command again'
  if (/no kernel image|cuda.*(not found|unavailable)|failed to initialize cuda/i.test(output)) return 'the graphics card is not available. Run: npm run check'
  return output.trim().split(/\r?\n/).filter((line) => !/^load_backend|^ggml_cuda_init|^\s*Device \d/.test(line)).slice(-3).join(' ').slice(-400) || 'it stopped without a message'
}

// isAlive is asked every second. Return true when something new was made, so a slow run is not mistaken for a stuck one.
function run(task, { family, folder }, options, isAlive = () => false) {
  return new Promise((resolve, reject) => {
    if (isStopped()) return reject(new Stopped())
    const engine = track(spawn(engineProgram, ['--task', task, '--family', family, '--model', folder, '--backend', 'cuda', ...options], { cwd: dirname(engineProgram), windowsHide: true }))
    let output = ''
    let answer = '' // without stderr. Its log lines land in the middle of a transcript
    let lastSign = Date.now()
    let stuck = false
    const collect = (text) => { output += text; lastSign = Date.now() }
    engine.stdout.setEncoding('utf8').on('data', (text) => { answer += text; collect(text) })
    engine.stderr.setEncoding('utf8').on('data', collect)
    const timer = setInterval(() => {
      if (isAlive()) lastSign = Date.now()
      if (Date.now() - lastSign > STUCK_AFTER) { stuck = true; engine.kill() }
    }, 1000)
    const stopWithUs = () => engine.kill()
    process.once('exit', stopWithUs)
    const cleanUp = () => { clearInterval(timer); process.off('exit', stopWithUs) }
    engine.on('error', (error) => { cleanUp(); reject(new Error(`The engine could not start: ${error.message}. Run: npm run check`)) })
    engine.on('close', (code) => {
      cleanUp()
      if (code === 0) return resolve(answer)
      if (isStopped()) return reject(new Stopped())
      mkdirSync(dirname(errorLog), { recursive: true })
      appendFileSync(errorLog, `\n=== ${new Date().toLocaleString('en-GB')}, step "${task}", exit code ${code}${stuck ? ', stuck' : ''} ===\n${output.trim()}\n`)
      reject(new Error(`The engine failed at "${task}": ${stuck ? 'no progress for 5 minutes, so it was stopped' : explainFailure(output)}. Full output: output/errors.log`))
    })
  })
}

async function inWorkFolder(action) {
  const folder = mkdtempSync(join(tmpdir(), 'narrate-'))
  try { return await action(folder) } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
}

// A script is spoken in one go, which sounds more natural than the engine's own joins. This is no limit on the text:
// the engine joins anything longer by itself. Raise both together, too few tokens cut off the ending.
const IN_ONE_GO = { text_chunk_size: 1500, max_tokens: 4000 }

// The clip and its words set who speaks, the direction sets how.
export const speechRequests = (jobs) => jobs.map(({ text, clip, direction, seed }, index) => ({
  id: `take_${index}`, text, voice_ref: clip.path, seed, options: { reference_text: clip.says, instruct: direction, guidance_scale: 4, ...IN_ONE_GO },
}))

// Without a clip, the description makes up a voice.
export const designRequests = (jobs) => jobs.map(({ text, description, seed }, index) => ({
  id: `take_${index}`, text: `(${description.replace(/[()\r\n]/g, ' ')})${text}`, seed, options: { guidance_scale: 2, num_inference_steps: 15 }, // above 2 most takes distort
}))

// The model loads once for all requests. Every file is saved as soon as it is finished, so stopping loses one at most.
async function render(task, model, requests, files, onSaved) {
  if (!files.length) return
  await inWorkFolder(async (folder) => {
    const list = join(folder, 'requests.json')
    writeFileSync(list, JSON.stringify({ requests }))
    let saved = 0
    const made = (index) => join(folder, `take_${index}.wav`)
    const save = () => {
      const file = files[saved]
      mkdirSync(dirname(file), { recursive: true })
      copyFileSync(made(saved), `${file}.part`)
      renameSync(`${file}.part`, file)
      saved++
      onSaved()
    }
    // The engine works in order, so a file is complete once the next one exists.
    const saveFinished = () => {
      const before = saved
      while (saved + 1 < files.length && existsSync(made(saved + 1))) save()
      return saved > before
    }
    await run(task, model, ['--request-sequence', list, '--out-dir', folder], saveFinished)
    while (saved < files.length) save()
  })
}

const filesOf = (jobs) => jobs.map(({ file }) => file)
// jobs: [{ text, clip: { path, says }, direction, seed, file }]
export const speak = (jobs, onSaved = () => {}) => render('clon', models.voice, speechRequests(jobs), filesOf(jobs), onSaved)
// jobs: [{ text, description, seed, file }]
export const design = (jobs, onSaved = () => {}) => render('tts', models.designer, designRequests(jobs), filesOf(jobs), onSaved)

function inBatch(files, action) {
  return inWorkFolder((folder) => {
    const input = join(folder, 'input')
    mkdirSync(input)
    files.forEach((file, index) => copyFileSync(file, join(input, `f${String(index).padStart(4, '0')}.wav`)))
    return action(input, folder, files.map((_, index) => `f${String(index).padStart(4, '0')}`))
  })
}

// The listener gives up on some recordings and takes the whole batch down with it. Halving the batch finds them.
// Such a recording counts as heard empty, so it is a bad take and not a failed run.
export async function listenAround(files, listen) {
  if (!files.length) return []
  try { return await listen(files) } catch (error) {
    if (!/reached max_tokens before EOS/i.test(error.message)) throw error
    if (files.length === 1) return ['']
    const half = files.length >> 1
    return [...await listenAround(files.slice(0, half), listen), ...await listenAround(files.slice(half), listen)]
  }
}

// Returns the spoken text of each file, empty when nothing could be made out.
export const transcribe = (files) => listenAround(files, listenToBatch)

// The listener can skip whole sentences of a long recording, mostly the ending. In short pieces it hears them.
// Not for every take: a piece now and then goes wrong where the whole recording went well.
const LONGEST_PIECE = 20 // seconds
export const transcribeInPieces = (files, listen = transcribe) => inWorkFolder(async (folder) => {
  const pieces = files.flatMap((file, index) => cutAtPauses(readWav(file), LONGEST_PIECE).map((audio, part) => {
    const path = join(folder, `${index}-${part}.wav`)
    writeWav(path, audio)
    return { index, path }
  }))
  const heard = await listen(pieces.map(({ path }) => path))
  return files.map((_, index) => heard.filter((text, piece) => pieces[piece].index === index && text).join(' '))
})

const recognize = input => run('asr', models.listener, ['--batch-audio-dir', input, '--request-option', 'language=en'])

export function transcribeReference(file, key) {
  return referenceTranscript(file, key, models.listener.family, () =>
    inBatch([file], async (input, folder, [id]) => ({ id, output: await recognize(input) })))
}

function listenToBatch(files) {
  return inBatch(files, async (input, folder, ids) => {
    const texts = transcripts(await recognize(input))
    return ids.map((id) => texts.get(id) ?? '')
  })
}

// Returns a voiceprint per file. Compare two with voiceMatch in checks.js.
export function voiceprints(files) {
  return inBatch(files, async (input, folder, ids) => {
    for (const id of ids) { // the model accepts 30 s at most
      const file = join(input, `${id}.wav`)
      const { rate, samples } = readWav(file)
      if (samples.length > 29 * rate) writeWav(file, { rate, samples: samples.slice(0, 29 * rate) })
    }
    await run('spk', models.voiceprint, ['--batch-audio-dir', input, '--out-dir', folder])
    return ids.map((id) => {
      const bytes = readFileSync(join(folder, id, 'speaker_embedding.f32'))
      return Float32Array.from({ length: bytes.length / 4 }, (_, index) => bytes.readFloatLE(index * 4))
    })
  })
}

// Removes music and noise. The input must be 44.1 kHz.
export async function isolateVoice(file, target) {
  await inWorkFolder(async (folder) => {
    await run('sep', models.separator, ['--audio', file, '--out-dir', folder])
    copyFileSync(join(folder, 'vocals.wav'), target)
  })
}
