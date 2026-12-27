# SD card

For an installation that plays tracks from a card, like a box with buttons. Every finished track then lands in the right folder by itself.

## Set it up

Create `narrations/card.json`:

```json
{
  "folder": "output/audio",
  "copiedTo": "D:/my-installation/sd-card/audio",
  "rate": 22050,
  "automatic": true,
  "folders": { "Kitchen": "types/01_kitchen/default" }
}
```

| Setting | Does |
|---|---|
| `folder` | Where the tracks are laid out like the card |
| `copiedTo` | Where you copy that folder to. The tool never writes there |
| `rate` | Sample rate of the clips. They are mono 16-bit WAV |
| `automatic` | Puts every finished track in its folder |
| `folders` | The folder for each `# Group` of a script |
| `voices` | A folder of its own for everything a voice says, easter eggs excepted |
| `addOns` | `"gollum": "evening"` sends a voice to the folder `evening` beside `default` |

Then copy `output/audio/` over the `audio` folder of the card.

## Good to know

- Single runs and other voices are tries. They go to the card only by hand.
- Tracks lose the number in their title.
- **Nothing is overwritten.** An older version moves to `output/replaced/`.
- After you moved or renamed clips by hand, run `npm run index`.
- `output/work/` can be emptied. Keep `output/audio/`, it holds every clip.

## Copy by hand

```powershell
npm run card kitchen        # only lists
npm run card kitchen copy   # copies
```

## Which clip is which script

`narrations/generated/card-index.json` lists every clip that is or was on the card. The tool keeps it up to date.

| Field | Says |
|---|---|
| `hash` | Fingerprint of the sound. It finds a clip again after a new name |
| `name`, `title`, `document`, `group`, `voice`, `direction`, `text` | The script |
| `onCard`, `places` | Where it is: button, category, `mode` and hours |
| `lastPlace` | Where a clip was that left the card |
| `events` | The events that used it |

Built for the [Hippie Safari](https://github.com/equilerex/hippie-safari) box. Its [card guide](https://github.com/equilerex/hippie-safari/blob/main/sd-card-sample/README.md) explains the folders and hours.
