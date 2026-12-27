# Voices

Each folder is a character. **Everything is here except the audio.**

| File | What it is | Here |
|---|---|:---:|
| `voice.json` | Character and pace, added to every script | ✅ |
| `direction.md` | How the character sounds. Read it before you record | ✅ |
| `writing.md` | How to write for the character. Only GLaDOS has one | ✅ |
| `reference.wav` | **Who speaks. Needed** | You make it |
| `clip.json` and its `.wav` | A livelier clip for the acting. Optional | You make it |

## Add the missing audio

1. Record 1 to 5 minutes in character. Save it as a 16-bit WAV in the folder, like `voices/david/raw.wav`.
2. Run this. It cleans the recording and creates `reference.wav`:

   ```powershell
   npm run voice:make david raw.wav
   ```

3. `npm run check` now says `OK  Voice: david`.

Too calm or too wild? [Add an acting clip](../docs/voices.md#make-it-act-better).

Audio is never committed here. To have it on several computers, [sync it with a private repository](../docs/private-files.md).
