// Records what each run spends its time on, and how hard the graphics card works, in output/telemetry/. Read it with: npm run stats
import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { track } from './children.js'
import { duration } from './progress.js'

const GPU_FIELDS = ['utilization.gpu', 'memory.used', 'memory.total', 'clocks.sm', 'clocks.max.sm', 'power.draw', 'enforced.power.limit', 'temperature.gpu', 'clocks_throttle_reasons.active']
const POWER_LIMIT = 0x4 | 0x80
const HEAT_LIMIT = 0x20 | 0x40

let file
let monitor

const write = (entry) => { if (file) appendFileSync(file, `${JSON.stringify({ at: Date.now(), ...entry })}\n`) }

export function startTelemetry(folder, details) {
  mkdirSync(folder, { recursive: true })
  file = join(folder, `${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.jsonl`)
  write({ type: 'run', ...details })
  monitor = track(spawn('nvidia-smi', [`--query-gpu=${GPU_FIELDS.join(',')}`, '--format=csv,noheader,nounits', '--loop=5'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }))
  monitor.on('error', () => {}) // no graphics card tool, so only times are recorded
  let unread = ''
  monitor.stdout.setEncoding('utf8').on('data', (text) => {
    const lines = (unread + text).split(/\r?\n/)
    unread = lines.pop() // a line can arrive in two pieces
    for (const line of lines) {
      const [load, memory, memoryTotal, clock, clockMax, power, powerLimit, heat, limits] = line.split(',').map(Number)
      if (Number.isFinite(load)) write({ type: 'gpu', load, memory, memoryTotal, clock, clockMax, power, powerLimit, heat, limits })
    }
  })
  return file
}

export function stopTelemetry() {
  monitor?.kill()
  monitor = undefined
  file = undefined
}

// Measures one step. The action may return details to record with it.
export async function measure(step, action) {
  const started = Date.now()
  let details
  try { return details = await action() } catch (error) { details = { failed: error.message.slice(0, 200) }; throw error } finally {
    write({ type: 'step', step, started, seconds: (Date.now() - started) / 1000, ...(details?.telemetry ?? (details?.failed ? details : {})) })
  }
}

const average = (values) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1)

export function summarize(text) {
  const entries = text.trim().split('\n').flatMap((line) => { try { return [JSON.parse(line)] } catch { return [] } })
  const steps = entries.filter(({ type }) => type === 'step')
  const lines = [...Map.groupBy(steps, ({ step }) => step)].map(([step, all]) => {
    const seconds = all.reduce((sum, one) => sum + one.seconds, 0)
    const takes = all.reduce((sum, one) => sum + (one.takes ?? 0), 0)
    const failed = all.filter((one) => one.failed).length
    return `${step.padEnd(18)} ${duration(seconds).padStart(10)}${takes ? `   ${takes} takes, ${(seconds / takes).toFixed(1)} s each` : ''}${failed ? `   ${failed} failed` : ''}`
  })
  const voice = steps.filter(({ step, takes }) => step === 'voice' && takes)
  if (voice.length) {
    const audio = voice.reduce((sum, one) => sum + (one.audioSeconds ?? 0), 0)
    const seconds = voice.reduce((sum, one) => sum + one.seconds, 0)
    lines.push(`Model start: ${average(voice.map(({ firstTake }) => firstTake)).toFixed(0)} s until the first take, ${voice.length} times`, `Speed: ${(seconds / audio).toFixed(2)} s of work per second of audio`)
  }
  const gpu = entries.filter((entry) => entry.type === 'gpu' && Number.isFinite(entry.limits) && steps.some((one) => one.step === 'voice' && entry.at >= one.started && entry.at <= one.started + one.seconds * 1000))
  if (gpu.length) {
    const of = (key) => average(gpu.map((sample) => sample[key]))
    const share = (mask) => Math.round(average(gpu.map(({ limits }) => limits & mask ? 100 : 0)))
    lines.push(
      `Graphics card while recording: ${of('load').toFixed(0)}% busy, ${of('clock').toFixed(0)} of ${gpu[0].clockMax} MHz, ${of('power').toFixed(0)} of ${of('powerLimit').toFixed(0)} W, ${of('heat').toFixed(0)} C`,
      `Memory: at most ${(Math.max(...gpu.map(({ memory }) => memory)) / 1024).toFixed(1)} of ${(gpu[0].memoryTotal / 1024).toFixed(1)} GB`,
      `Slowed down by power limit ${share(POWER_LIMIT)}% of the time, by heat ${share(HEAT_LIMIT)}%`)
  }
  return lines.join('\n') || 'Nothing was measured'
}

export const summarizeFile = (path) => summarize(readFileSync(path, 'utf8'))
