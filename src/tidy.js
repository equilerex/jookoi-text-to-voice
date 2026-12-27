// Finds what is off in the Markdown of a narration, and fixes what can be fixed without touching a word.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { askedVoice, decode, splitDocument } from './document.js'
import { readPassage } from './passage.js'
import { listVoices, loadVoice } from './voice.js'

// Only layout: code fences, escaped or cramped headings, bold around a heading, and codes an editor left behind.
export function cleanFormat(source) {
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  return source.split(/\r?\n/).filter((line) => !/^\s*```/.test(line)).map((line) => decode(line)
    .replace(/^\s*\*\*\s*(#{1,6}\s.*?)\s*\*\*\s*$/, '$1')
    .replace(/^\s*((?:\\#)+)/, (_, marks) => marks.replaceAll('\\', ''))
    .replace(/^(#{1,6})(?=[^#\s])/, '$1 ')
    .replace(/^(#{1,6}\s+)\*\*(.+?)\*\*\s*$/, '$1$2')).join(eol)
}

const MOST_WORDS = 45 // a longer direction gets ignored

// A direction holds the scene of this script only. Returns what is wrong with it.
function directionProblems(direction, { name, passage: { character, pace } }) {
  const problems = []
  if ([character, pace].some((own) => own && direction.includes(own)) || /\bSpeak (at|slowly|with)\b/.test(direction)) problems.push(`the direction repeats the character or the pace, which come from voices/${name}/voice.json`)
  const words = direction.split(/\s+/).length
  if (words > MOST_WORDS) problems.push(`the direction has ${words} words, at most ${MOST_WORDS} work`)
  return problems
}

// Returns a list of sentences about what a person has to look at.
export function formatProblems(source, voices = listVoices()) {
  const problems = []
  const scripts = splitDocument(source)
  const all = scripts ?? [{ title: '', source }]
  const unknownVoices = new Map()
  if (scripts) {
    const lines = source.replace(/^\uFEFF?(---[\s\S]*?\n---)?/, '').split(/\r?\n/).map((line) => line.trim())
    const first = lines.findIndex((line) => /^#{1,6}\s/.test(line))
    if (lines.slice(0, first).some((line) => line && !/^(\/\/|```)/.test(line))) problems.push('There is text before the first heading. It is not part of any title')
    const titleLevel = Math.max(...scripts.map(({ level }) => level))
    for (const { title, level } of scripts) if (level < titleLevel) problems.push(`"${title}" looks like a group, but has text directly under it`)
    if (scripts.some(({ group }) => group)) for (const { title, group } of scripts) if (!group) problems.push(`"${title}" is not under any group`)
    lines.forEach((line, index) => {
      const [, marks] = line.match(/^(#{1,6})\s/) ?? []
      if (marks?.length !== titleLevel) return
      const next = lines.slice(index + 1).find((other) => other && !/^(\/\/|```)/.test(other))
      if (!next || /^#{1,6}\s/.test(next)) problems.push(`The title "${line.slice(titleLevel).trim()}" has no text`)
    })
  }
  const directions = new Map()
  for (const script of all) {
    const about = script.title ? `"${script.title}": ` : ''
    if (script.cutOff) problems.push(`${about}the text stops at "${script.cutOff.slice(-40)}"`)
    const asked = askedVoice(script.source)
    const voice = voices.find((name) => name.toLowerCase() === asked?.toLowerCase())
    if (asked && !voice) unknownVoices.set(asked, (unknownVoices.get(asked) ?? 0) + 1)
    try {
      const { direction } = readPassage(script.source)
      if (!direction) continue
      if (directions.has(direction)) problems.push(`${about}same direction as "${directions.get(direction)}"`)
      directions.set(direction, script.title)
      if (voice) problems.push(...directionProblems(direction, loadVoice(voice)).map((problem) => about + problem))
    } catch (error) { problems.push(about + error.message) }
  }
  for (const [asked, titles] of unknownVoices) problems.unshift(`There is no voice "${asked}" (${titles} ${titles > 1 ? 'titles' : 'title'}). Choose one on the page`)
  return [...new Set(problems)]
}

// The original is kept in narrations/.before-cleanup/. Returns whether anything changed.
export function tidyFile(file) {
  const source = readFileSync(file, 'utf8')
  const clean = cleanFormat(source)
  if (clean === source) return false
  const backups = join(dirname(file), '.before-cleanup')
  mkdirSync(backups, { recursive: true })
  copyFileSync(file, join(backups, `${basename(file, '.md')} ${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.md`))
  writeFileSync(file, clean)
  return true
}
