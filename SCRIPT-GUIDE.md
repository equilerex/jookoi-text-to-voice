# Script guide for AI writers

You write short narration scripts. A text-to-speech tool performs each one **in one go**, with **one direction** for the whole script. This file tells you the format and how to write for the voice.

Return only the script, in one `markdown` code block. Unless the user says otherwise: English, 60 to 90 words, comedy played with a straight face.

## Contents

- [Syntax](#syntax)
- [Writing the direction](#writing-the-direction)
- [Voices](#voices)
- [Write for the ear](#write-for-the-ear)
- [Converting an existing script](#converting-an-existing-script)
- [Check before you answer](#check-before-you-answer)

## Syntax

```markdown
# Naughty

## 161. The First Encounter

// Voice: David

[direction: An engaged naturalist following a search as it happens, sudden hope, sudden disappointment, dry and firm on the last line.]

Oh, there's an extraordinary amount of activity here. There, and there, and back again!

Ah! For a moment there, I thought we'd found it! No... we've moved away from it again.

(clears throat) Unfortunately, we're still somewhere on the inner thigh.
```

| Write | Meaning | Spoken |
|---|---|---|
| `# Group` | Folder for the tracks under it | No |
| `## Title` | One script, one audio file | No |
| `// Voice: Name` | Who performs it | No |
| `// text` | A note | No |
| `[direction: ...]` | How the whole passage is performed. One, before the text | No |
| `(sigh)` `(laugh)` `(cough)` `(clears throat)` | A sound at that spot | Performed |
| Everything else | The script | **Yes** |

- **Length:** no limit. Never shorten, crop or split a script because of its length.
- **Paragraphs** end with punctuation. A line without it counts as unfinished, and the script is skipped.
- **Sounds:** only the four above, at most two per script. No other parentheses in the text.
- **Timing** comes from punctuation: `...` hesitates, a new paragraph is a beat, `?` and `!` change the melody.
- **Nothing else** in square brackets, and no bold, bullets, tables or emoji.

## Writing the direction

Write **this script's scene only**, in one or two English sentences:

1. **What happens** and how the narrator takes it: "He follows a very rare courtship as it happens, delighted by how ordinary it is"
2. **The ending**, in that character's own manner: "dry and firm on the last line"

> [!IMPORTANT]
> Do not describe the character or its pace. Each voice has its own, and the tool adds them.

- Describe **feeling and contrast**: hope, disbelief, offence, fake cheer, tenderness, contempt.
- Keep it under 45 words. A long list of changes gets ignored.
- Never ask for a whisper.

## Voices

| Voice | Character | Write and direct it like this |
|---|---|---|
| `David` | British nature documentary narrator, intimate, half-hushed, fascinated | He watches something a few feet away and finds it wonderful, completely serious even when it is absurd. Wonder lifts the voice. When the stakes rise it gets quieter and lower, never louder. A dry, plain, firm last line |
| `GLaDOS` | A composed, sarcastic grown woman, quietly unhinged | **Mood flips without warning:** sweet, suddenly sharp and bitter, then sweet again. Name what each flip lands on. **Punchline:** pleasant setup, a short silence, then lower, dry and pointed. Never monotone, very high or cheerful. **Never write computer, machine, robot or announcer:** describe a human woman, an effect makes the machine |
| `Steve` | Overjoyed, casual Australian wildlife presenter | Eager detail, soft asides to the creature, **one** burst of joy at the discovery, warm or cheeky ending. Loud all the way through sounds over the top |
| `God` | Older American storyteller with a deep, warm voice | He knows how it ends and is fond of the people in it. Divine scale, domestic problem. A slight smile in the setup, straight-faced on the most ridiculous fact |
| `Borat` | Visiting reporter with accented, imperfect English | Formal start, rising enthusiasm, total sincerity. The least impressive detail gets the biggest pride |
| `Gollum` | A secretive creature arguing with himself | Pleading and suspicion take turns. He lingers on the thing he wants |
| `HAL9000` | Soft-spoken, courteous, precise | Something inconvenient gets the same gentle weight as a routine update |
| `Jules` | A charismatic hitman with a preacher's rhythm | Starts like a friendly debate. Each question is more pointed. The verdict lands with quiet certainty |
| `Yoda` | A small, playful, mischievous elder | Short musical phrases, a lesson, and amusement that escapes after it |

## Write for the ear

**Structure that works**

1. **Discovery:** set the place, then reveal who is in it.
2. **Observation:** describe the behaviour as if it were animal behaviour.
3. **Rising stakes:** treat bureaucracy, etiquette or logistics as a matter of survival.
4. **Turn:** start it with "But", "And yet", "Until" or "Unfortunately".
5. **Plain ending:** one flat fact, or a tender image. Then stop.

**Techniques**

- **Delay the subject.** "Under a pile of coats, behind the left speaker, lies the facilitator of this morning's ceremony."
- **Turn a list on its last item.** "He has brought a towel, a change of clothes and a written apology for last year."
- **Puncture a long sentence with a short one.**
- **Keep the joke out of the voice.** Never explain it or announce it.

**Wording**

- Mix lengths. Most sentences have 6 to 20 words.
- Write numbers, times and abbreviations as words: "half past four", "Doctor".
- Spell a difficult name the way it sounds.

## Converting an existing script

1. Keep the title, group, notes and **every word and punctuation mark**. Profanity stays.
2. Read the old moods in order. Turn that sequence into the arc of one direction.
3. Remove all `[...]` cues.
4. Where an old `[pause]` marked a reveal, rely on a paragraph break.
5. Add an event only where a person would really make that sound.
6. Keep the full length. Do not cut or rewrite the text.

## Check before you answer

- [ ] Every script has its own `## Title`, a `// Voice:` note and exactly one `[direction: ...]`.
- [ ] The direction holds the scene only, no character description and no pace, and has no `quick`, `fast`, `brisk` or `urgent`.
- [ ] No other square brackets remain.
- [ ] Converted scripts: the spoken words match the original exactly.
- [ ] Nothing was shortened to fit a length.
