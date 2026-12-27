// Builds the public page where people listen to the Hippie Safari clips and vote: listen/ over the shared files of app/.
// It goes to web/tracks/ of the hippie-safari repository and is published with that site. The page plays the clips that are
// published there and reads the list of them there, so this only adds the texts. No audio is copied.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isRegen } from '../app/config.js'
import { cardPlaces, readCardSettings } from './card.js'
import { readGenerated } from './generated.js'
import { cardLogFile, cardSettingsFile, generatedFile, root, siteFolder as site, trackNameOfFile } from './paths.js'

export const listenFolder = join(site, 'tracks')
export const LISTEN_ADDRESS = 'https://safari.jookoi.com/tracks/'
// Everything of app/ that the page uses. Nothing here can make or delete a track.
const SHARED = ['tokens.css', 'styles.css', 'fonts', 'config.js', 'scripts.js', ...['document-list', 'panel-box', 'play-button', 'speed-slider', 'status-light'].map((name) => `components/${name}.js`)]

// The script of every clip in clips, by the fingerprint of the clip: { hash: { title, voice, group, text } }.
// clips: entries of the card log. documents: what library() gives. generated: what readGenerated() gives.
export function textsOf(clips, documents, generated, trackName = trackNameOfFile) {
  const scripts = Map.groupBy(documents.flatMap(({ document, scripts: own }) => own.map((script) => ({ ...script, document }))).sort((a, b) => isRegen(a.document) - isRegen(b.document)), ({ name }) => name)
  const spoken = new Map(generated.map((entry) => [`${entry.track}@${Date.parse(entry.made)}`, entry]))
  const found = clips.flatMap(({ name, hash, track, made }) => {
    const entry = track && spoken.get(`${trackName(track)}@${Math.floor(made)}`)
    const script = scripts.get(name)?.[0]
    if (!entry && !script) return []
    // Without an entry the text is the one of now. It may differ a little from an older clip.
    return [[hash, { title: script?.title ?? name, voice: entry?.voice || script?.voice || script?.asked || '', group: script?.group ?? '', text: entry?.text ?? script.text }]]
  })
  return Object.fromEntries(found.sort(([a], [b]) => a < b ? -1 : 1))
}

export function buildListen(documents, isDoubtful) {
  if (!existsSync(join(site, 'events.json'))) throw new Error(`${site} was not found. The page is part of the Hippie Safari site`)
  const { folder } = readCardSettings(cardSettingsFile)
  // Clips that are published, and the ones on the card now, which are published next.
  const published = new Set(readdirSync(join(site, 'generated')).filter((name) => name.endsWith('.json')).flatMap((name) => JSON.parse(readFileSync(join(site, 'generated', name), 'utf8')).clips.map(({ sourceHash }) => sourceHash)))
  const doubtful = new Set(documents.flatMap(({ document, scripts }) => scripts.filter(({ name, voice }) => isDoubtful({ document, name, voice })).map(({ name }) => name)))
  const onCard = new Set([...cardPlaces(cardLogFile, folder).values()].flat().filter(({ name }) => !doubtful.has(name)).map(({ hash }) => hash))
  const log = readFileSync(cardLogFile, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter(({ hash }) => published.has(hash) || onCard.has(hash))
  const texts = textsOf(log, documents, readGenerated(generatedFile))
  const json = JSON.stringify(texts, null, 1)
  if (/[a-z]:[\\/]{1,2}\w|\/Users\/|\/home\//i.test(json)) throw new Error('The texts hold a path of this computer. Nothing was built')

  rmSync(listenFolder, { recursive: true, force: true })
  SHARED.forEach((name) => cpSync(join(root, 'app', name), join(listenFolder, name), { recursive: true }))
  cpSync(join(root, 'listen'), listenFolder, { recursive: true })
  writeFileSync(join(listenFolder, 'texts.json'), `${json}\n`)
  return { texts: Object.keys(texts).length, published: published.size, without: [...published].filter((hash) => !texts[hash]).length }
}
