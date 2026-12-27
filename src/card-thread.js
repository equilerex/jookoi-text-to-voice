// One card job, started by card-work.js. A file of its own, because library.js imports card-work.js.
import { workerData } from 'node:worker_threads'
import { updateCard } from './library.js'
import { putOnCard, takeScriptsOffCard } from './remove.js'

const jobs = { update: updateCard, pick: putOnCard, remove: takeScriptsOffCard }
jobs[workerData.cardJob](workerData.items)
