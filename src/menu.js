// The menu of "npm start". Every choice asks what it needs, then runs one of the normal commands in cli.js.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface, emitKeypressEvents } from 'node:readline'
import { listDocuments, scriptsOf } from './library.js'
import { root } from './paths.js'
import { listVoices } from './voice.js'

const colour = (code) => (text) => `\x1b[${code}m${text}\x1b[0m`
const [bold, dim, cyan] = [colour(1), colour(90), colour(96)]

class Back extends Error {} // Esc, or an empty answer

// A file dragged into the terminal arrives in quotes, from PowerShell with "& " before them.
export const cleanPath = (text) => text.trim().replace(/^&\s*/, '').replace(/^(["'])(.*)\1$/, '$2')

// What to type to get the same without the menu.
export const typed = ([command, ...options]) => ['npm run', command, ...options.map((option) => /^[\w./\\:-]+$/.test(option) ? option : `"${option}"`)].join(' ')

// Each "ask" returns the command with its options.
export const sections = [
  { title: 'Make audio', choices: [
    { name: 'Open the page', hint: 'pick scripts, generate, listen', ask: () => ['app'] },
    { name: 'Generate audio', hint: 'from a script, here in the terminal', ask: askNarrate },
    { name: 'New script', hint: 'an empty file to write in', ask: async () => ['new', await question('Name of the script')] },
  ] },
  { title: 'Process recordings', choices: [
    { name: 'Split speakers', hint: 'one wav per person, without silence and music', ask: askSplit },
    { name: 'Clone a voice', hint: 'from a recording', ask: askClone },
    { name: 'Make up a voice', hint: 'from a description', ask: async () => ['voice:design', await question('Name of the new voice'), await question('Describe the voice, like: An old sailor, deep rough voice, slow and amused')] },
  ] },
  { title: 'Look and fix', choices: [
    { name: 'Check the setup', hint: 'graphics card, engine, models, voices', ask: () => ['check'] },
    { name: 'List the voices', hint: 'and their characters', ask: () => ['voices'] },
    { name: 'What is made', hint: 'every title of a script', ask: async () => ['titles', await pickDocument()] },
    { name: 'Tidy the scripts', hint: 'fixes the layout, lists mistakes', ask: () => ['tidy'] },
    { name: 'Sync recordings', hint: 'with your private repository', ask: () => ['private', 'sync'] },
    { name: 'Why takes failed', hint: 'per voice', ask: () => ['failures'] },
  ] },
]

// Up, down and Enter. A number jumps to that line. Returns the choice.
function choose(title, groups) {
  const choices = groups.flatMap((group) => group.choices)
  const width = Math.max(...choices.map(({ name }) => name.length))
  const { stdin, stdout } = process
  return new Promise((done, fail) => {
    let [at, digits, drawn] = [0, '', 0]
    const draw = () => {
      // A long list shows the part around the chosen line, so redrawing never scrolls.
      const room = Math.max(5, (stdout.rows ?? 30) - 6 - groups.length * 2)
      const from = Math.max(0, Math.min(at - Math.floor(room / 2), choices.length - room))
      const lines = [bold(title)]
      let number = 0
      for (const group of groups) {
        const shown = group.choices.map((choice) => ({ ...choice, number: number++ })).filter((choice) => choice.number >= from && choice.number < from + room)
        if (group.title && shown.length) lines.push('', dim(group.title))
        for (const { name, hint, number: own } of shown) {
          const label = `${String(own + 1).padStart(3)}  ${name.padEnd(hint ? width : 0)}`.slice(0, (stdout.columns ?? 100) - 4)
          const extra = hint && label.length + hint.length + 6 < (stdout.columns ?? 100) ? `  ${dim(hint)}` : ''
          lines.push(`${own === at ? cyan(`>${label}`) : ` ${label}`}${extra}`)
        }
      }
      lines.push('', dim('Up and down, Enter to choose, Esc to go back'))
      stdout.write(`${drawn ? `\x1b[${drawn}A` : ''}\r\x1b[J${lines.join('\n')}\n`)
      drawn = lines.length
    }
    const finish = (action) => {
      stdin.off('keypress', onKey)
      stdout.write('\x1b[?25h')
      action()
    }
    const onKey = (text, key = {}) => {
      if (key.ctrl && key.name === 'c') return finish(() => process.exit(130))
      if (key.name === 'escape') return finish(() => fail(new Back()))
      if (key.name === 'return' || key.name === 'enter') return finish(() => done(choices[at]))
      if (key.name === 'up') at = (at + choices.length - 1) % choices.length
      else if (key.name === 'down') at = (at + 1) % choices.length
      if (/^\d$/.test(text ?? '')) {
        digits = Number(digits + text) <= choices.length ? digits + text : text
        if (Number(digits) >= 1 && Number(digits) <= choices.length) at = Number(digits) - 1
      } else digits = ''
      draw()
    }
    emitKeypressEvents(stdin)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.on('keypress', onKey)
    stdout.write('\x1b[?25l')
    draw()
  })
}

function question(text, optional = false) {
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((done, fail) => {
    lines.on('SIGINT', () => { lines.close(); process.exit(130) })
    lines.question(`\n${bold(text)} ${dim(optional ? '(Enter to skip)' : '(empty to go back)')}\n> `, (answer) => {
      lines.close()
      if (answer.trim() || optional) done(answer.trim())
      else fail(new Back())
    })
  })
}

const pick = async (title, names) => (await choose(title, [{ choices: names.map((name) => ({ name })) }])).name

function pickDocument() {
  const documents = listDocuments()
  if (!documents.length) throw new Error('There are no scripts in narrations/ yet. Choose "New script" first')
  return pick('Which script?', documents)
}

async function askNarrate() {
  const document = await pickDocument()
  const scripts = scriptsOf(document)
  if (scripts.length === 1) return ['narrate', document]
  const { ask } = await choose(`${document}: ${scripts.length} titles`, [{ choices: [
    { name: 'Everything that is not made yet', ask: () => ['narrate', document] },
    { name: 'The next few', ask: async () => ['narrate', document, 'next', await question('How many')] },
    { name: 'One title', ask: async () => ['narrate', document, await pick('Which title?', scripts.map(({ title }) => title))] },
    { name: 'New takes for one title', ask: async () => ['redo', document, await pick('Which title?', scripts.map(({ title }) => title))] },
  ] }])
  return ask()
}

async function askSplit() {
  const source = cleanPath(await question('Audio file or folder. You can drag it into this window'))
  const out = cleanPath(await question('Folder for the result', true))
  return ['split', source, ...(out ? [out] : [])]
}

async function askClone() {
  const other = 'A new voice'
  const voices = listVoices()
  const voice = voices.length ? await pick('Which voice?', [...voices, other]) : other
  const name = voice === other ? await question('Name of the new voice') : voice
  return ['voice:make', name, cleanPath(await question('The recording, a wav file. You can drag it into this window'))]
}

function releaseKeyboard() {
  process.stdin.setRawMode(false)
  process.stdin.pause()
}

// Ctrl+C ends the command, not the menu. The command stops its own programs, so it does not go through children.js. The terminal mode is given back only here: switching it between two questions loses the first answer.
function run(command) {
  console.log(`\n${dim(`The same without the menu: ${typed(command)}`)}\n`)
  releaseKeyboard()
  const stay = () => {}
  process.on('SIGINT', stay)
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(root, 'src/cli.js'), ...command], { stdio: 'inherit' })
    child.on('error', (error) => console.error(`Error: ${error.message}`))
    child.on('close', () => { process.off('SIGINT', stay); done() })
  })
}

export async function menu() {
  for (;;) {
    console.log()
    let chosen
    try { chosen = await choose('Text to voice', [...sections, { title: '', choices: [{ name: 'Quit' }] }]) } catch (error) { if (!(error instanceof Back)) throw error }
    if (!chosen?.ask) return releaseKeyboard()
    try { await run(await chosen.ask()) } catch (error) { if (!(error instanceof Back)) console.error(`Error: ${error.message}`) }
  }
}
