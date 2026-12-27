// Splits one document into many scripts. Each heading is a title, the text under it is that title's script.

// The settings block at the top, and the line where the text starts. The only setting is the voice.
export function readSettings(source) {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  if (lines[0]?.trim() !== '---') return { settings: {}, lines, first: 0 }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  if (end < 0) throw new Error('The settings block at the top is missing its closing ---')
  const settings = {}
  for (const line of lines.slice(1, end).filter((line) => line.trim())) {
    const [, key, value] = line.match(/^\s*(\w+)\s*:\s*(.+?)\s*$/) ?? []
    if (key !== 'voice') throw new Error(`Unknown setting "${line.trim()}". Only voice: is used`)
    settings.voice = value
  }
  return { settings, lines, first: end + 1 }
}

// Editors leave codes like &#x20; behind. Without this they would be read aloud.
export const decode = (text) => text.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
const plain = (text) => decode(text).replace(/\\([\\`*_{}[\]()#+\-.!&~>|])/g, '$1').replace(/\*+/g, '').replace(/\s+/g, ' ').trim()
const fileName = (title) => title.replace(/[<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').replace(/[. ]+$/, '').slice(0, 100).trim()
export const cleanTitle = (title) => fileName(plain(title))
const isItalicNote = (line) => /^\*[^*].*[^*]\*$/.test(line) || /^_[^_].*_$/.test(line)

// Returns undefined for an ordinary story, which has at most one heading with text under it. always: one heading is enough.
export function splitDocument(source, always = false) {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  let settings = ''
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
    if (end > 0) settings = `${lines.splice(0, end + 1).join('\n')}\n`
  }
  const sections = []
  for (const raw of lines) {
    const line = decode(raw).trim()
    if (line.startsWith('```')) continue // a whole document pasted as a code block
    const [, marks, heading] = line.match(/^(#{1,6})\s+(.+?)\s*#*$/) ?? []
    if (/^#{1,6}$/.test(line)) sections.push({ title: '', level: line.length, lines: [] })
    else if (heading) sections.push({ title: plain(heading), level: marks.length, lines: [] })
    else if (/^([-*_]\s*){3,}$/.test(line) || isItalicNote(line)) sections.at(-1)?.lines.push('')
    else sections.at(-1)?.lines.push(plain(line))
  }
  const hasText = (section) => section.lines.some((line) => line && !line.startsWith('//'))
  // A heading without text of its own is the group of the deeper headings that follow it.
  const groups = []
  for (const section of sections) {
    while (groups.length && groups.at(-1).level >= section.level) groups.pop()
    if (hasText(section)) section.group = groups.at(-1)?.title ?? ''
    else groups.push(section)
  }
  const written = sections.filter(hasText)
  if (written.length < 2 && !always) return undefined

  const used = new Map()
  return written.map(({ title, level, group, lines: body }) => {
    const base = fileName(title) || 'Untitled'
    const count = (used.get(base.toLowerCase()) ?? 0) + 1
    used.set(base.toLowerCase(), count)
    const cutOff = body.filter((line) => line && !line.startsWith('//')).find((line) => !/[.!?…:;,\]"'”’)–—-]$/.test(line))
    const folder = fileName(group)
    return { title, level, group: folder.toLowerCase() === 'takes' ? `${folder} group` : folder, name: count > 1 ? `${base} (${count})` : base, source: settings + body.join('\n'), cutOff }
  })
}

// The document without one script. Every other script stays exactly as it was, otherwise this throws. Empty when none is left.
export function withoutScript(source, name) {
  const scriptsIn = (text) => splitDocument(text, true) ?? []
  const rest = scriptsIn(source).filter((script) => script.name !== name)
  if (!rest.length) return ''
  const wanted = JSON.stringify(rest)
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const lines = source.split(/\r?\n/)
  const headings = lines.flatMap((line, index) => /^#{1,6}(\s|$)/.test(decode(line).trim()) ? [index] : [])
  const titleAt = (index) => cleanTitle(decode(lines[index]).trim().replace(/^#+\s*/, '').replace(/\s*#*$/, '')) || 'Untitled'
  for (const [position, start] of headings.entries()) {
    if (titleAt(start) !== name.replace(/ \(\d+\)$/, '') && titleAt(start) !== name) continue
    const text = [...lines.slice(0, start), ...lines.slice(headings[position + 1] ?? lines.length)].join(eol)
    if (JSON.stringify(scriptsIn(text)) === wanted) return text
  }
  throw new Error(`"${name}" could not be taken out of its document. Nothing was changed`)
}

// A script names its voice in a note, like "// Peacocks, Voice: GLaDOS", or in the settings block.
export function askedVoice(source) {
  const [, noted] = source.match(/^\s*\/\/.*\bVoice:\s*([^,\n]+?)\s*(?:,|$)/im) ?? []
  if (noted) return noted
  try { return readSettings(source).settings.voice } catch { return undefined } // a broken block is reported where the text is read
}

// "next 12" is the next 12 scripts without a finished track. Anything else is searched for in the titles.
export function chooseScripts(scripts, wanted, count, isFinished) {
  if (wanted !== 'next' || count === undefined) return findScripts(scripts, wanted)
  if (!/^[1-9]\d*$/.test(count)) throw new Error(`"next ${count}" needs a number, like next 12`)
  return scripts.filter((script) => !script.cutOff && !isFinished(script)).slice(0, Number(count))
}

export function findScripts(scripts, wanted) {
  if (!wanted) return scripts
  const text = wanted.toLowerCase()
  const exact = scripts.filter(({ name, title }) => [name.toLowerCase(), title.toLowerCase()].includes(text))
  const found = exact.length ? exact : scripts.filter(({ title }) => title.toLowerCase().includes(text))
  if (!found.length) throw new Error(`No title contains "${wanted}"`)
  return found
}
