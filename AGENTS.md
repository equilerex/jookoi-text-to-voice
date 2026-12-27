# Agent guide

Local narration tool: a written script in, an acted voiceover out.

- If `_jookoi-architecture/AGENTS.md` exists, read it before anything else. It holds the owner's private rules and wins over this file.
- Using the tool: [README.md](README.md), [commands](docs/commands.md), [voices](docs/voices.md)

## Always

- **Text in, finished track out.** Do not add steps where people compare versions or pick takes. One exception: a track the checks doubt waits under **Review** on the page.
- Never commit audio or output. Of a voice, `voice.json`, `direction.md` and `writing.md` are public. `.gitignore` decides, and what it keeps out goes to the private repository ([private files](docs/private-files.md)). Never add a private file with `git add -f`.
- Ask before anything that renders. The graphics card is often in use.
- Scripts have no length limit. Never shorten, crop or split one, and never write such a limit in a guide.

## Voices

When diagnosing a change in delivery, check the active reference clip and its transcript first. Breeze tends to follow the clip's mood and energy. Compare the effective character, scene and pace separately. The model never receives `direction.md`, only `passage` in `voice.json`.

- Every voice is its own character. Character and pace come only from its own `voice.json`, the clip from its own `clip.json`, never from another voice, a shared file, a script, code or a guide. Something that works for one voice may be copied to another on purpose, never inherited.
- A `[direction: ...]` holds the scene of that script only.
- Among good takes the livelier one wins, for every voice. Never prefer calm takes.
- Never choose takes by voice match alone. It rewards flat ones.
- Never allow whispering or pace words like `quick` in a direction.
- Never describe GLaDOS as a machine. The effect does that part.

## Sound quality

- Level a reference clip to about -24 dB and convert it to 16 kHz before use.
- Clean the source recording once in `voice:make`. Never process generated audio to remove noise.
- Artificial pitch changes were rejected. Pitch comes from the text and the direction.

## Code

- Plain Node, no dependencies. Two Python jobs run through `uv`: `src/flat-notes.py` for voices with `passageEffect`, `src/split-voices.py` for `npm run split`.
- `app/` is Vue from a CDN with a pinned version, no build step. `state.js` holds what views share and every request, `scripts.js` what is worked out from it, `config.js` the fixed names and orders, `tokens.css` the colours. A new view is a file in `app/views/` and a line in `app/app.js`.
- The server listens on 127.0.0.1 and refuses other hosts and origins. Keep that: it can read recordings and start renders.
- The queue lives in `src/queue.js`. The page only shows it and must never keep its own copy. Only the process that makes the tracks writes `output/queue.json`.
- Start every program through `track` in `src/children.js`. Otherwise a stop leaves it running.
- Everything on the graphics card goes through `onGraphicsCard`.
- Changing what goes into `key` in `src/narrate.js` renders every take again.
- `npm test` does not use the graphics card and does not touch `output/`. `narrate`, `redo`, `voice:make`, `voice:design` and the page do.
- `npm start` opens the menu in `src/menu.js`. A choice only collects answers and runs a command of `cli.js`. A new command that people use gets a line there and in `docs/commands.md`.
- Commands take positional arguments. PowerShell can drop `--` in `npm run`.
- `SCRIPT-GUIDE.md` primes other AIs to write scripts and must stand alone. Update it when the syntax or the voices change.
