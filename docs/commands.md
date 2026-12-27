# Commands

`npm start` opens a menu for most of these. A name with spaces goes in quotes.

## Make audio

| Command | Does |
|---|---|
| `npm run app` | Opens the page |
| `npm run new <name>` | Creates an empty script |
| `npm run narrate <document>` | Makes every track that is missing or whose text changed. Stop with Ctrl+C, the same command continues |
| `npm run narrate <document> next 12` | The next 12 without a track |
| `npm run narrate <document> "Kettle"` | Only titles with this text |
| `npm run redo <document> "Kettle"` | New takes for one title |
| `npm run play <document>` | Plays the track, or opens the folder |

## Voices and recordings

| Command | Does |
|---|---|
| `npm run split <file or folder> [out folder]` | One wav per speaker, without silence and music |
| `npm run voice:make <voice> <recording.wav>` | Clones a voice from a recording |
| `npm run voice:design <voice> "<description>"` | Makes up a voice from a description |
| `npm run voices` | Lists the voices and their characters |

`split` runs on the processor and downloads its packages the first time. It also takes `.mp3`, `.flac`, `.ogg`, `.m4a` and `.aac`.

## Look and fix

| Command | Does |
|---|---|
| `npm run check` | Checks the graphics card, engine, models and voices |
| `npm run titles <document>` | What is in it, and what is done |
| `npm run tidy [document]` | Fixes the layout and lists what else is off |
| `npm run failures` | Why takes and scripts failed, per voice |
| `npm run stats` | Where the time went in the last run |

## Keep records

| Command | Does |
|---|---|
| `npm run private sync` | Syncs recordings and notes with [your private repository](private-files.md) |
| `npm run texts` | Adds missing tracks to the record of spoken texts |
| `npm run fold <document>` | For a finished `-regen` document: its tracks replace the old ones in the main document, then it is deleted |
| `npm run card <document> [copy]` | Lists what is on the [SD card](sd-card.md). `copy` copies |
| `npm run index` | Lists every clip on the card with its script |
| `npm run listen` | Builds the public voting page of the Hippie Safari site |
| `npm test` | Runs the tests. Does not use the graphics card |
