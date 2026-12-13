#!/usr/bin/env python3
"""beats_from_audio.py — detects the beats of a song and writes a CSV for beatcut.jsx.

Usage:
    python beats_from_audio.py song.mp3 -o beats.csv
    python beats_from_audio.py song.wav -o beats.csv --mode onsets      # every attack, not just the pulse
    python beats_from_audio.py song.wav -o beats.csv --bpm 128 --beats-per-bar 4 --json beats.json

Output (CSV):
    time,strength,kind
    0.511,0.82,downbeat
    0.975,0.64,beat

Requires: pip install librosa soundfile
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np


@dataclass
class Beat:
    time: float       # seconds
    strength: float   # 0..1, attack strength at that point
    kind: str         # "downbeat" (1st beat of the bar), "beat" or "onset"


def detect_beats(y: np.ndarray, sr: int, mode: str = "beats", bpm: float | None = None,
                 beats_per_bar: int = 4, hop_length: int = 512) -> tuple[float, list[Beat]]:
    """Returns (tempo_bpm, list of Beat). Pure function: takes already loaded audio."""
    import librosa

    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
    peak = float(onset_env.max()) if onset_env.size and onset_env.max() > 0 else 1.0

    if mode == "onsets":
        frames = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, hop_length=hop_length,
                                            units="frames", backtrack=False)
        tempo = 0.0
        kinds = ["onset"] * len(frames)
    else:
        tempo_arr, frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr,
                                                    hop_length=hop_length, bpm=bpm, units="frames")
        tempo = float(np.atleast_1d(tempo_arr)[0])
        # Marks a "downbeat" every N beats, starting at the strongest of the first N beats.
        kinds = ["beat"] * len(frames)
        if len(frames) and beats_per_bar > 0:
            first = frames[:beats_per_bar]
            start = int(np.argmax(onset_env[first])) if len(first) else 0
            for i in range(start, len(frames), beats_per_bar):
                kinds[i] = "downbeat"

    times = librosa.frames_to_time(frames, sr=sr, hop_length=hop_length)
    beats = [Beat(time=round(float(t), 4),
                  strength=round(float(onset_env[min(int(f), len(onset_env) - 1)]) / peak, 3),
                  kind=k)
             for t, f, k in zip(times, frames, kinds)]
    return tempo, beats


def write_csv(beats: list[Beat], path: Path) -> None:
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["time", "strength", "kind"])
        for b in beats:
            w.writerow([f"{b.time:.4f}", f"{b.strength:.3f}", b.kind])


def write_json(beats: list[Beat], tempo: float, path: Path) -> None:
    path.write_text(json.dumps({"tempo": round(tempo, 2), "beats": [asdict(b) for b in beats]},
                               ensure_ascii=False, indent=2), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Detects beats and writes a CSV for beatcut.jsx")
    ap.add_argument("audio", type=Path)
    ap.add_argument("-o", "--out", type=Path, default=None, help="output CSV (default: <audio>.beats.csv)")
    ap.add_argument("--json", type=Path, default=None, help="also write JSON")
    ap.add_argument("--mode", choices=["beats", "onsets"], default="beats")
    ap.add_argument("--bpm", type=float, default=None, help="force the BPM if detection is off by double/half")
    ap.add_argument("--beats-per-bar", type=int, default=4)
    ap.add_argument("--sr", type=int, default=22050)
    a = ap.parse_args(argv)

    import librosa
    if not a.audio.exists():
        print(f"File not found: {a.audio}", file=sys.stderr)
        return 2
    y, sr = librosa.load(str(a.audio), sr=a.sr, mono=True)
    tempo, beats = detect_beats(y, sr, mode=a.mode, bpm=a.bpm, beats_per_bar=a.beats_per_bar)
    out = a.out or a.audio.with_suffix(".beats.csv")
    write_csv(beats, out)
    if a.json:
        write_json(beats, tempo, a.json)
    print(f"{len(beats)} marks, ~{tempo:.1f} BPM -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
