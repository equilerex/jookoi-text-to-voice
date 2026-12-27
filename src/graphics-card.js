// Everything that uses the graphics card goes through here: one run at a time, measured.
import { lockFile, telemetryFolder } from './paths.js'
import { lockRun } from './run-lock.js'
import { startTelemetry, stopTelemetry, summarizeFile } from './telemetry.js'

export async function onGraphicsCard(what, action) {
  const unlock = lockRun(lockFile, what)
  const measurements = startTelemetry(telemetryFolder, { what })
  try { return await action() } finally {
    stopTelemetry()
    unlock()
    console.log(`\nWhere the time went (npm run stats shows this again):\n${summarizeFile(measurements)}`)
  }
}
