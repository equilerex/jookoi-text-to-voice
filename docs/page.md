# The page

`npm run app`, or **Open the page** in the menu. Keep the terminal window open while it works.

## Generate

1. Choose a document and tick titles.
2. Press **Generate selected**.
3. Click a voice name next to a title to play it.

| Want | Do |
|---|---|
| A new take | Generate the same title again. It replaces the old track |
| Another narrator | Change the voice at the top. It is saved beside the first as `<title> (voice).wav` |
| A long list for the night | **Add to queue** from any number of documents, then **Generate queue** |
| Everything that is missing | Under **Queue**, open **Not generated yet**, then **Queue all** |
| More to choose from | Tick **Best of three**. The liveliest good take wins |
| To stop | **Stop now**. Finished takes are kept |

The queue survives a restart and never starts by itself. A script that fails gets one more try at the end.

## Review

Tracks the checks doubt wait here with the reason. **Keep**, **Throw away and queue again** or **Throw away**. "The words may be wrong" is often only a different spelling, so listen first.

## Change a text

Click a title to read its script and play every recording of it. `older text` means the words changed since, `older direction` only the direction. **What changed** shows both side by side.

- **Make a variation** copies the script to **Single run**. The original stays.
- **Variants** lists texts with more than one recording. **Keep only this** deletes the others.
- **Delete** removes the script and its audio for good. The text stays in `narrations/.before-cleanup/`.

## Where files go

| Folder | Holds |
|---|---|
| `output/work/<document>/` | Tracks and takes |
| `output/audio/` | Finished tracks, when you use an [SD card layout](sd-card.md) |
| `narrations/generated/generated-texts.md` | What every track speaks |

Your files stay on your computer. The page loads one file from the internet, the Vue library.
