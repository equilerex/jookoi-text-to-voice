import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = dirname(dirname(fileURLToPath(import.meta.url)))
export const voicesFolder = join(root, 'voices')
export const narrationsFolder = join(root, 'narrations')
export const outputFolder = join(root, 'output')
// Takes, doubtful tracks and tries. The finished clips are in output/audio/, laid out like the SD card.
export const workFolder = join(outputFolder, 'work')
// How the records name a track: "<document>/<group>/<name>.wav". Older log entries are from before output/work/ existed.
export const trackNameOfFile = (file) => relative(outputFolder, file).replaceAll('\\', '/').replace(/^work\//, '')
export const errorLog = join(outputFolder, 'errors.log')
export const failureLog = join(outputFolder, 'failures.jsonl')
export const reviewFile = join(outputFolder, 'review.json')
export const telemetryFolder = join(outputFolder, 'telemetry')
export const lockFile = join(outputFolder, 'running.json')
export const queueFile = join(outputFolder, 'queue.json')
export const referenceWordsFile = join(outputFolder, 'reference-words.json')
export const cardSettingsFile = join(narrationsFolder, 'card.json')
export const generatedFile = join(narrationsFolder, 'generated', 'generated-texts.md')
export const cardIndexFile = join(narrationsFolder, 'generated', 'card-index.json')
export const siteFolder = join(root, '../hippie safari/web')
export const cardLogFile = join(outputFolder, 'card-log.jsonl')
export const engineProgram = join(root, 'engine/audio.cpp-v0.9.9/audiocpp_cli.exe')

const HOST = 'https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main'
const model = (family, folder, file, neededFor, hostFolder = folder) => ({ family, folder: join(root, 'models', folder), url: `${HOST}/${hostFolder}/${file}`, neededFor })
// neededFor is empty for a model that every track needs.
export const models = {
  voice: model('breeze_tts', 'Breeze-TTS-2-GGUF', 'breeze-tts-2-q8_0.gguf', ''), // non-commercial licence
  listener: model('canary_asr', 'Canary-180M-Flash-GGUF', 'canary-180m-flash-q8_0.gguf', ''),
  voiceprint: model('wespeaker', 'WeSpeaker-GGUF', 'wespeaker-resnet34-lm-f32.gguf', '', 'WeSpeaker-ResNet34-LM-GGUF'),
  separator: model('mel_band_roformer', 'Mel-Band-RoFormer-GGUF', 'mel-band-roformer-q8_0.gguf', 'voice:make'),
  designer: model('voxcpm2', 'VoxCPM2-GGUF', 'voxcpm2-q8_0.gguf', 'voice:design'),
}
