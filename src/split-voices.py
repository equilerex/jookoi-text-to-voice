# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = [
#   "numpy>=2.0",
#   "scipy>=1.10",
#   "soundfile==0.14.0",
#   "speechbrain==1.1.2",
#   "faster-whisper>=1.1",
#   "torch>=2.7.1",
#   "torchaudio>=2.7.1",
# ]
#
# [tool.uv.sources]
# torch = { index = "pytorch-cpu" }
# torchaudio = { index = "pytorch-cpu" }
#
# [[tool.uv.index]]
# name = "pytorch-cpu"
# url = "https://download.pytorch.org/whl/cpu"
# explicit = true
# ///
# One file per speaker. Silence and music with nobody talking are left out.
# Usage: split-voices.py <file-or-folder> [out-folder]
# Names are speaker-01, speaker-02. The same actor in two personas, or two similar voices, often stay mixed.
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.spatial.distance import squareform

AUDIO = {".wav", ".flac", ".ogg", ".mp3", ".m4a", ".aac"}
SR = 16000
# Centroids at least this alike are one voice. A two-way split at or below SPLIT_BELOW,
# with both sides a real share of the cluster, is two people (measured on the HAL and Borat clips).
SAME_PERSON = 0.38
SPLIT_BELOW = 0.60
MIN_HALF = 4
MIN_SHARE = 0.28
MIN_SPEAKER = 1.2
GAP = 0.18
CACHE = Path.home() / ".cache" / "jookoi-split-voices"


def die(message):
    print(f"Error: {message}", file=sys.stderr)
    raise SystemExit(1)


def read_mono(path):
    try:
        audio, rate = sf.read(path, always_2d=True, dtype="float32")
        return audio.mean(axis=1), int(rate)
    except Exception:
        return read_ffmpeg(path)


def read_ffmpeg(path):
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True,
    )
    if probe.returncode != 0 or not probe.stdout.strip().isdigit():
        die(f"Cannot read {path.name}. It needs to be a wav, or ffmpeg has to be on PATH.")
    rate = int(probe.stdout.strip())
    decoded = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-"],
        capture_output=True,
    )
    if decoded.returncode != 0 or not decoded.stdout:
        die(f"ffmpeg could not read {path.name}.")
    return np.frombuffer(decoded.stdout, dtype=np.float32).copy(), rate


def at_rate(audio, rate, target):
    if rate == target:
        return audio
    return np.interp(
        np.linspace(0, len(audio) - 1, int(len(audio) * target / rate)),
        np.arange(len(audio)),
        audio,
    ).astype(np.float32)


def merge_gaps(spans, max_gap):
    if not spans:
        return []
    merged = [list(spans[0])]
    for start, end in spans[1:]:
        if start - merged[-1][1] <= max_gap:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return [(start, end) for start, end in merged]


def speech_regions(vad, get_timestamps, audio):
    stamps = get_timestamps(
        torch.from_numpy(audio), vad, sampling_rate=SR,
        threshold=0.5, min_speech_duration_ms=250, min_silence_duration_ms=350,
        speech_pad_ms=80, return_seconds=True,
    )
    return merge_gaps([(stamp["start"], stamp["end"]) for stamp in stamps], 0.28)


def windows_for(regions):
    windows = []
    for region, (start, end) in enumerate(regions):
        if end - start < 0.55:
            continue
        if end - start <= 6.5:
            windows.append((region, start, end))
            continue
        cursor = start
        while cursor < end - 0.55:
            stop = min(cursor + 5.0, end)
            windows.append((region, cursor, stop))
            cursor = stop
    return windows


def embed(encoder, audio, windows):
    vectors = []
    with torch.no_grad():
        for _, start, end in windows:
            chunk = audio[int(start * SR):int(end * SR)]
            wave = torch.from_numpy(np.ascontiguousarray(chunk)).unsqueeze(0)
            vector = encoder.encode_batch(wave).squeeze().cpu().numpy().astype(np.float64)
            norm = np.linalg.norm(vector) or 1
            vectors.append(vector / norm)
    return np.stack(vectors)


def centers(vectors, labels):
    found = {}
    for voice in set(int(value) for value in labels):
        group = vectors[labels == voice]
        center = group.mean(axis=0)
        found[voice] = center / (np.linalg.norm(center) or 1)
    return found


def merge_similar(vectors, labels, threshold):
    labels = labels.copy()
    while True:
        found = centers(vectors, labels)
        voices = list(found)
        if len(voices) < 2:
            break
        pair, closest = None, threshold
        for left in range(len(voices)):
            for right in range(left + 1, len(voices)):
                score = float(found[voices[left]] @ found[voices[right]])
                if score >= closest:
                    closest, pair = score, (voices[left], voices[right])
        if pair is None:
            break
        labels[labels == pair[1]] = pair[0]
    return labels


def split_mixed(vectors, labels):
    labels = labels.copy()
    next_id = int(labels.max()) + 1
    pending = list(set(int(value) for value in labels))
    while pending:
        voice = pending.pop()
        member = np.flatnonzero(labels == voice)
        if len(member) < MIN_HALF * 2:
            continue
        subset = vectors[member]
        distance = np.clip(1 - np.clip(subset @ subset.T, -1, 1), 0, 2)
        np.fill_diagonal(distance, 0)
        halves = fcluster(linkage(squareform(distance, checks=False), method="average"), t=2, criterion="maxclust")
        counts = [int((halves == half).sum()) for half in (1, 2)]
        if min(counts) < MIN_HALF or min(counts) / sum(counts) < MIN_SHARE:
            continue
        pair = []
        for half in (1, 2):
            group = subset[halves == half]
            center = group.mean(axis=0)
            pair.append(center / (np.linalg.norm(center) or 1))
        if float(pair[0] @ pair[1]) > SPLIT_BELOW:
            continue
        labels[member[halves == 2]] = next_id
        pending.extend((voice, next_id))
        next_id += 1
    return labels


def cluster(vectors):
    if len(vectors) == 1:
        return np.zeros(1, dtype=int)
    distance = np.clip(1 - np.clip(vectors @ vectors.T, -1, 1), 0, 2)
    np.fill_diagonal(distance, 0)
    tree = linkage(squareform(distance, checks=False), method="average")
    pieces = min(24, len(vectors))
    labels = np.zeros(len(vectors), dtype=int) if pieces == 1 else fcluster(tree, t=tree[-(pieces - 1), 2] - 1e-6, criterion="distance") - 1
    return split_mixed(vectors, merge_similar(vectors, labels, SAME_PERSON))


def speaker_spans(regions, windows, labels):
    spans = [(start, end, int(label)) for (_, start, end), label in zip(windows, labels)]
    totals = {}
    for start, end, label in spans:
        totals[label] = totals.get(label, 0) + (end - start)
    keep = {label for label, seconds in totals.items() if seconds >= MIN_SPEAKER} or ({max(totals, key=totals.get)} if totals else set())
    kept = [span for span in spans if span[2] in keep]
    for start, end in regions:
        if any(span[0] < end and span[1] > start for span in spans):
            continue
        nearest, gap = None, 1.0
        for kept_start, kept_end, label in kept:
            distance = min(abs(start - kept_end), abs(end - kept_start))
            if distance < gap:
                gap, nearest = distance, label
        if nearest is not None:
            kept.append((start, end, nearest))
    grouped = {}
    for start, end, label in kept:
        grouped.setdefault(label, []).append((start, end))
    ordered = sorted(grouped, key=lambda label: -sum(end - start for start, end in grouped[label]))
    return [(rank, merge_gaps(sorted(grouped[label]), 0.35)) for rank, label in enumerate(ordered, start=1)]


def write_speaker(mono, rate, spans, dest):
    gap = np.zeros(int(GAP * rate), dtype=np.float32)
    pieces = []
    for index, (start, end) in enumerate(spans):
        piece = mono[max(0, int(start * rate)):min(len(mono), int(end * rate))]
        if len(piece):
            pieces.append(piece)
            if index != len(spans) - 1:
                pieces.append(gap)
    if not pieces:
        return 0
    out = np.concatenate(pieces)
    peak = float(np.max(np.abs(out)))
    if peak > 0.99:
        out *= 0.99 / peak
    dest.parent.mkdir(parents=True, exist_ok=True)
    sf.write(dest, out, rate, subtype="PCM_16")
    return len(out) / rate


def sample_text(whisper, audio, spans):
    if whisper is None:
        return ""
    pieces, filled = [], 0.0
    for start, end in spans:
        if filled >= 18:
            break
        stop = min(end, start + (18 - filled))
        pieces.append(audio[int(start * SR):int(stop * SR)])
        filled += stop - start
    if not filled:
        return ""
    heard = whisper.transcribe(np.concatenate(pieces).astype(np.float32), vad_filter=False)
    return " ".join(segment.text.strip() for segment in heard[0]).strip()


def clips_in(source):
    path = Path(source)
    if path.is_file():
        return [path]
    if not path.is_dir():
        die(f"Cannot find {source}")
    found = [item for item in sorted(path.iterdir()) if item.is_file() and item.suffix.lower() in AUDIO]
    if not found:
        die(f"No audio files in {source}")
    return found


def load_models():
    # The ONNX model, because torch 2.16 took out torch.jit.load, which the other one needs.
    vad, utils = torch.hub.load("snakers4/silero-vad", "silero_vad", trust_repo=True, onnx=True, force_onnx_cpu=True)
    from speechbrain.inference.speaker import EncoderClassifier
    encoder = EncoderClassifier.from_hparams(
        source="speechbrain/spkrec-ecapa-voxceleb",
        savedir=str(CACHE / "ecapa"),
        run_opts={"device": "cpu"},
    )
    try:
        from faster_whisper import WhisperModel
        whisper = WhisperModel("base", device="cpu", compute_type="int8")
    except Exception as error:
        print(f"No transcript samples: {error}", file=sys.stderr)
        whisper = None
    return vad, utils[0], encoder, whisper


def split_file(path, folder, models):
    vad, get_timestamps, encoder, whisper = models
    mono, rate = read_mono(path)
    small = at_rate(mono, rate, SR)
    regions = speech_regions(vad, get_timestamps, small)
    speech = sum(end - start for start, end in regions)
    print(f"\n== {path.name}", flush=True)
    print(f"speech {speech:.0f}s of {len(small) / SR:.0f}s", flush=True)
    wins = windows_for(regions)
    if not wins:
        print("no speech", flush=True)
        return []
    labels = cluster(embed(encoder, small, wins))
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("speaker-*.wav"):
        old.unlink()
    written = []
    for rank, spans in speaker_spans(regions, wins, labels):
        dest = folder / f"speaker-{rank:02d}.wav"
        seconds = write_speaker(mono, rate, spans, dest)
        quote = sample_text(whisper, small, spans)
        print(f"speaker-{rank:02d} {seconds:.0f}s  {quote[:160]}", flush=True)
        written.append((dest, seconds, quote[:160]))
    return written


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help", "help"):
        print("Usage: split-voices.py <file-or-folder> [out-folder]")
        raise SystemExit(0 if len(sys.argv) > 1 else 2)
    source = Path(sys.argv[1])
    files = clips_in(source)
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else (source if source.is_dir() else source.parent) / "by-character"
    print(f"{len(files)} file{'s' if len(files) != 1 else ''} -> {out}", flush=True)
    models = load_models()
    lines = []
    for path in files:
        for dest, seconds, quote in split_file(path, out / path.stem[:60], models):
            lines.append(f"{seconds:7.1f}s  {dest.relative_to(out).as_posix()}  {quote}")
    if lines:
        out.mkdir(parents=True, exist_ok=True)
        (out / "clips.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"\n{len(lines)} clips in {out}", flush=True)


if __name__ == "__main__":
    main()
