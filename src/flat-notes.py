# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["pyworld==0.3.5", "numpy==2.5.5", "soundfile==0.14.0", "setuptools==84.2.1"]
# ///
# Holds every syllable on one flat note, at the height the acting gave it. Loudness and speed stay as they are.
# WORLD splits a voice into pitch, colour and breath, so the pitch can be replaced without cutting up the sound.
# Usage: flat-notes.py in.wav out.wav
import sys
import numpy as np
import pyworld
import soundfile

FRAME_MS = 5.0
SHORTEST = 16  # frames in a syllable before another may start
SIDE = 12      # frames on each side in which a loudness dip has to be the lowest point
DIP = 2.0      # dB a dip has to be deep to count as the border between two syllables
SMOOTH = np.hanning(9) / np.hanning(9).sum()


def syllables(voiced, colour):
    loudness = np.convolve(10 * np.log10(colour.sum(1) + 1e-12), SMOOTH, 'same')
    found, start = [], 0
    while start < len(voiced):
        if not voiced[start]:
            start += 1
            continue
        end = start
        while end < len(voiced) and voiced[end]:
            end += 1
        cuts = [start]
        for at in range(start + SIDE, end - SIDE):
            lowest = loudness[at] == loudness[max(start, at - SIDE):min(end, at + SIDE + 1)].min()
            depth = min(loudness[max(start, at - 2 * SIDE):at].max(), loudness[at:min(end, at + 2 * SIDE)].max()) - loudness[at]
            if lowest and depth > DIP and at - cuts[-1] >= SHORTEST:
                cuts.append(at)
        cuts.append(end)
        found += [(a, b) for a, b in zip(cuts, cuts[1:]) if b - a >= 5]
        start = end
    return found


def flatten(sound, rate):
    pitch, times = pyworld.harvest(sound, rate, f0_floor=80, f0_ceil=600, frame_period=FRAME_MS)
    pitch = pyworld.stonemask(sound, pitch, times, rate)
    colour = pyworld.cheaptrick(sound, pitch, times, rate)
    breath = pyworld.d4c(sound, pitch, times, rate)
    voiced = pitch > 0
    if not voiced.any():
        return sound
    notes = np.where(voiced, 69 + 12 * np.log2(np.maximum(pitch, 1) / 440), np.nan)
    flat = pitch.copy()
    for start, end in syllables(voiced, colour):
        flat[start:end] = 440 * 2 ** ((round(np.nanmedian(notes[start:end])) - 69) / 12)
    made = pyworld.synthesize(flat, colour, breath, rate, FRAME_MS)[:len(sound)]
    made *= np.sqrt((sound ** 2).mean() / (made ** 2).mean())
    return made * min(1, 0.95 / np.abs(made).max())


if __name__ == '__main__':
    source, target = sys.argv[1:3]
    sound, rate = soundfile.read(source, dtype='float64')
    soundfile.write(target, flatten(np.ascontiguousarray(sound.mean(1) if sound.ndim > 1 else sound), rate), rate, subtype='PCM_16')
