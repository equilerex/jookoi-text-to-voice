// Is there enough space before a long run? Too little disk refuses, a full graphics card only warns.
import { spawnSync } from 'node:child_process'
import { existsSync, statfsSync } from 'node:fs'
import { outputFolder, root } from './paths.js'

const DISK_GB = 2
const CARD_MB = 5800 // the largest voice model with its working memory

export function checkRoom() {
  const { bavail, bsize } = statfsSync(existsSync(outputFolder) ? outputFolder : root)
  const disk = bavail * bsize / 1024 ** 3
  if (disk < DISK_GB) throw new Error(`Only ${disk.toFixed(1)} GB free on the disk. Free up at least ${DISK_GB} GB first`)
  const { stdout } = spawnSync('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 10_000, windowsHide: true })
  const free = Number.parseInt(stdout, 10)
  return free < CARD_MB ? `Only ${(free / 1024).toFixed(1)} GB free on the graphics card. Close other programs that use it, or this run can fail or crawl` : undefined
}
