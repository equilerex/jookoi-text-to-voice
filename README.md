<div align="center">

<h1><img src="docs/banner.svg" alt="Text to voice: written scripts in, acted voiceovers out" width="100%"></h1>

**Write a script, pick a character, get an acted voiceover.**<br>
For parody and hobby projects. Everything runs on your own computer.

[![Platform: Windows](https://img.shields.io/badge/platform-Windows-2e2a4a)](#set-up)
[![Graphics card: NVIDIA 8 GB](https://img.shields.io/badge/NVIDIA-8%20GB-2e2a4a)](#set-up)
[![Node 22 or newer, no dependencies](https://img.shields.io/badge/node-22%2B%20(zero%20deps)-2e2a4a)](#set-up)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2e2a4a)](LICENSE)

[Start](#start) · [Write a script](#write-a-script) · [Voices](#voices) · [Tools](#tools) · [Set up](#set-up) · [Fix a problem](#fix-a-problem)

<br>

<img src="docs/page.png" alt="The page: scripts on the left, titles with a play button per recording on the right" width="100%">

<sub>The page. Tick titles, generate, listen.</sub>

</div>

## Start

First time? [Set up](#set-up) comes first.

```powershell
npm start
```

Or double-click `start.cmd`. A menu opens. Pick with the arrow keys and Enter:

```text
Make audio
>  1  Open the page     pick scripts, generate, listen
   2  Generate audio    from a script, here in the terminal
   3  New script        an empty file to write in

Process recordings
   4  Split speakers    one wav per person, without silence and music
   5  Clone a voice     from a recording
   6  Make up a voice   from a description

Look and fix
   7  Check the setup   graphics card, engine, models, voices
   ...
```

It asks for what it needs. Only want the page? `npm run app` opens it at `http://localhost:4321`.

<p align="center"><img src="docs/divider.svg" alt="" width="100%"></p>

## Write a script

Save a `.md` file in `narrations/`. Every `##` title becomes one audio file.

```markdown
# Kitchen

## The Communal Kettle

// Voice: David

[direction: He watches a sacred ritual unfold, full of hope, and is quietly crushed. Dry on the last line.]

At the edge of the kitchen, a lone male approaches the communal kettle.

He lifts it slowly... and discovers that it is empty.
```

| Line | Does |
|---|---|
| `# Kitchen` | Folder for the tracks under it. Optional |
| `// Voice:` | Who speaks. `David` when left out |
| `[direction: ...]` | How this scene is acted. Optional |

📚 **Over 500 ready scripts** are in [`narrations/`](narrations/), from the [Hippie Safari](https://github.com/equilerex/hippie-safari) box. Adult humour.

💡 **Let an AI write new ones.** Give it [SCRIPT-GUIDE.md](SCRIPT-GUIDE.md).

**What happens next:** the voice performs the whole script, code checks the words and the sound, and you get a `.wav` in `output/`. About 25 seconds of work per take.

<p align="center"><img src="docs/divider.svg" alt="" width="100%"></p>

## Voices

Nine ready parody characters, with every text that shaped them. **Only the audio is missing: you record your own take.**

| Voice | Character |
|---|---|
| [`david`](voices/david/direction.md) | Nature documentary narrator, half-hushed and fascinated |
| [`glados`](voices/glados/direction.md) | Composed, sarcastic, quietly unhinged. With a machine effect |
| [`steve`](voices/steve/direction.md) | Overjoyed Australian wildlife presenter |
| [`god`](voices/god/direction.md) | Deep, warm, unhurried storyteller |
| [`borat`](voices/borat/direction.md) | Proud and very polite visiting reporter |
| [`gollum`](voices/gollum/direction.md) | Secretive creature arguing with himself |
| [`hal9000`](voices/hal9000/direction.md) | Soft-spoken and courteous spacecraft computer |
| [`jules`](voices/jules/direction.md) | Hitman with a preacher's rhythm |
| [`yoda`](voices/yoda/direction.md) | Small, playful, mischievous elder |

**Use one:**

1. Record 1 to 5 minutes in character. The brief linked above says how it should sound.
2. Run `npm start`, choose **Clone a voice**, pick the character and drag your `.wav` in.

**Your own character:** same steps, choose **A new voice**. Or skip recording and choose **Make up a voice**.

Which file goes where: [voices/README.md](voices/README.md). Tuning: [docs/voices.md](docs/voices.md).

<p align="center"><img src="docs/divider.svg" alt="" width="100%"></p>

## Tools

| Tool | Use it when |
|---|---|
| **Split speakers**<br>`npm run split <file or folder>` | A clip has several people, music or silence. You get `speaker-01.wav`, `speaker-02.wav`. Two similar voices can end up in one file |
| **Clone a voice**<br>`npm run voice:make <voice> <recording.wav>` | You have a recording. It removes music, tries several parts and keeps the best one |
| **Make up a voice**<br>`npm run voice:design <voice> "<description>"` | You have no recording |
| **Check the setup**<br>`npm run check` | Something does not work |

Every command: [docs/commands.md](docs/commands.md). The queue, reviews and variants of the page: [docs/page.md](docs/page.md).

<p align="center"><img src="docs/divider.svg" alt="" width="100%"></p>

## Set up

You need Windows, an NVIDIA card with 8 GB, [Node.js 22+](https://nodejs.org/) and 11 GB of free disk space. There is no `npm install`.

**1. Engine.** Unpack both files into `engine/audio.cpp-v0.9.9/`. Keep this exact version.

- [audio.cpp v0.9.9](https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-bin-windows-x64-cuda12.4.zip) (480 MB)
- [CUDA files](https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-cudart-windows-x64-cuda12.4.zip) (610 MB)

**2. Models.** Put each file in its own folder in `models/`.

| Model | For | Folder |
|---|---|---|
| [Breeze TTS 2](https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main/Breeze-TTS-2-GGUF/breeze-tts-2-q8_0.gguf) (5.1 GB) | The voice | `Breeze-TTS-2-GGUF` |
| [Canary](https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main/Canary-180M-Flash-GGUF/canary-180m-flash-q8_0.gguf) (250 MB) | Hearing wrong words | `Canary-180M-Flash-GGUF` |
| [WeSpeaker](https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main/WeSpeaker-ResNet34-LM-GGUF/wespeaker-resnet34-lm-f32.gguf) (27 MB) | Comparing voices | `WeSpeaker-GGUF` |
| [Mel-Band RoFormer](https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main/Mel-Band-RoFormer-GGUF/mel-band-roformer-q8_0.gguf) (250 MB) | Cloning a voice | `Mel-Band-RoFormer-GGUF` |
| [VoxCPM2](https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main/VoxCPM2-GGUF/voxcpm2-q8_0.gguf) (3 GB) | Optional. Making up a voice | `VoxCPM2-GGUF` |

**3. uv.** Only for **Split speakers** and the `glados` effect.

```powershell
winget install astral-sh.uv
```

**4. Check it.** `SKIP` is fine, `FAIL` says what to do.

```powershell
npm run check
```

**5. Record a voice.** See [Voices](#voices). Then [write a script](#write-a-script).

> [!IMPORTANT]
> Breeze TTS 2 is licensed for research and **non-commercial** use only.

## Fix a problem

| Problem | Do this |
|---|---|
| A track sounds off | Generate it again. Takes differ a lot |
| It races through the text | Remove words like `quick` from the direction |
| It ignores the direction | Shorten it to one or two sentences |
| Too flat or too wild | Record a [livelier or calmer clip](docs/voices.md#make-it-act-better) |
| A name is said wrong | Spell it as it sounds |
| Very slow, or out of memory | Close games, video editors and other AI tools |
| Anything else | `npm run check`, then look in `output/errors.log` |

<details>
<summary><b>What is in which folder</b></summary>

```text
app/          the page
src/          the tool
docs/         guides
voices/       one folder per voice, without the audio
narrations/   the scripts
output/       your audio, the queue and the logs, not in git
engine/       audio.cpp, not in git
models/       the models, not in git
listen/       a public page where people vote on clips, for one project
```

Recordings are not in git. [Sync them with a private repository](docs/private-files.md), or back them up yourself.

</details>

## More

- [docs/commands.md](docs/commands.md): every command
- [docs/page.md](docs/page.md): everything the page can do
- [docs/voices.md](docs/voices.md): record, clone and tune a voice
- [docs/private-files.md](docs/private-files.md): your recordings on several computers
- [docs/sd-card.md](docs/sd-card.md): put tracks on an SD card for an installation
- [SCRIPT-GUIDE.md](SCRIPT-GUIDE.md): give this to an AI that writes scripts
- [AGENTS.md](AGENTS.md): for AI agents that change the code

**Built on** [audio.cpp](https://github.com/0xShug0/audio.cpp), Breeze TTS 2, [VoxCPM2](https://github.com/OpenBMB/VoxCPM), Canary, WeSpeaker, Mel-Band RoFormer, [WORLD](https://github.com/mmorise/World) and [Vue](https://vuejs.org/). Each has its own licence.

The code and texts here are [MIT](LICENSE). The voices are fan-made parodies, not connected to the people or films they play on.
