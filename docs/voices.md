# Voices

Record one of the ready characters, clone your own voice, or make one up. All of it is also in the menu of `npm start`.

## Contents

- [Use a ready character](#use-a-ready-character)
- [Clone a voice](#clone-a-voice)
- [Record a good source](#record-a-good-source)
- [Describe a voice](#describe-a-voice)
- [Give it a character](#give-it-a-character)
- [Make it act better](#make-it-act-better)
- [Settings](#settings)

## Use a ready character

The folders in `voices/` hold characters without recordings:

| File | Holds | In git |
|---|---|---|
| `voice.json` | Character and pace. The tool adds them to every script | Yes |
| `direction.md` | A brief for whoever records or writes for it. The tool does not read it | Yes |
| `reference.wav` | Who speaks. `voice:make` creates it from your recording | No |
| `clip.json` | Another clip for the acting, [optional](#make-it-act-better) | No |

Read the brief, record your own take, then:

```powershell
npm run voice:make david my-recording.wav
```

## Clone a voice

1. Put the recording in `voices/<voice>/`.
2. Run:

   ```powershell
   npm run voice:make narrator my-recording.wav
   ```

3. [Give it a character](#give-it-a-character).

It removes music and noise, tries several sections, and keeps the one whose clone sounds most like the speaker. An earlier `reference.wav` is renamed, not deleted.

A script names it with `// Voice: narrator`. Without that line, `david` reads.

More than one person in the recording? Run `npm run split <file>` first and use the best `speaker-01.wav`.

## Record a good source

- 🎭 **Perform it** in the style you want back. The clone copies the delivery.
- ⏱️ **1 to 5 minutes**, one accent, natural flowing sentences.
- 🎙️ **16-bit WAV**, 44.1 or 48 kHz.
- 🔇 **Quiet room.** Music can be removed, but a clean recording still wins.
- 🚫 **No** effects or noise reduction.

## Describe a voice

```powershell
npm run voice:design old-sailor "An old sailor, deep rough voice, slow and amused"
```

It tries four voices and keeps the clearest one. Run it again for another result.

Descriptions that worked:

- An older American man, very deep warm resonant voice, calm, wise and unhurried storyteller with gentle humour
- A man with a soft, breathy, high tenor voice, playful, flirtatious and mysterious, intimate, close to the microphone

## Give it a character

Who speaks and at what pace is part of the voice. The tool adds it to every script of that voice.

`voices/old-sailor/voice.json`:

```json
{
  "reference": "reference.wav",
  "passage": {
    "character": "An old sailor with a deep, rough voice, amused by everything.",
    "pace": "Speak slowly, with a pause before each punchline."
  }
}
```

- Describe a **person**, in one sentence. Words like "computer" or "robot" make the voice read flat.
- Put the pace only in `pace`. "Quick" or "brisk" makes it race.
- Nothing is shared between voices.

> [!WARNING]
> Changing `passage` or the clip makes new takes for **every** script of that voice, the next time it is generated.

## Make it act better

The voice carries on in the manner of one clip. A calm clip gives a calm voice. By default that is `reference.wav`.

To use a livelier one:

1. Save 5 to 18 seconds as a 16-bit WAV in the folder of the voice. It should hold the manner you want most, with some contrast in it.
2. Create `clip.json` in the same folder, with the **exact** words:

```json
{ "file": "teasing.wav", "says": "Oh, there is another one. How nice for you." }
```

`reference.wav` stays the measure of who is speaking.

## Settings

All go in the `voice.json` of that voice.

| Setting | Does |
|---|---|
| `reference` | The clip that says who speaks. Default `reference.wav` |
| `passage` | `character` and `pace`, added to every script |
| `passageEffect` | `flat-notes` makes it a machine: every syllable on one note |
| `lowestMatch` | How much a take must sound like the reference, 0 to 1. Default 0.6. An excited voice needs less, like 0.4 |
| `takes` | Takes per script. Default 1. More are made only when a script came out as silence or gibberish |
| `description` | Used as the character when `passage` has none |
