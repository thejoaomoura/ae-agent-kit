---
name: ae-beatcut
description: Cuts or marks an After Effects edit to the rhythm of the music. Detects the beats of the audio with librosa (beats_from_audio.py) and creates markers or spreads the selected clips or panels across the beats (beatcut.jsx). Use when the user asks for a beatcut, cutting on the beat, syncing cuts to music, marking beats on the timeline, a "movie x comic" edit, or a velocity edit in AE.
metadata:
  short-description: Cut or mark an AE edit on the beat
---

# Beatcut in After Effects

## Step 1: beats from the audio (Python, runs outside AE)
```bash
pip install librosa soundfile          # once
python "<skill>/scripts/beats_from_audio.py" song.mp3 -o beats.csv
python "<skill>/scripts/beats_from_audio.py" song.mp3 -o beats.csv --mode onsets   # every attack (good for hi-hats or vocals)
python "<skill>/scripts/beats_from_audio.py" song.mp3 -o beats.csv --bpm 128       # if detection lands on double or half the tempo
```
Check the printed BPM. If the song has an intro without drums, delete the first CSV lines or use `offsetFrames`.

## Step 2: in AE
Open the comp and select the layers that go into the cut (clips or comic panels, in the order they should alternate).
```bash
python "<skill ae-run-jsx>/scripts/ae_run.py" "<skill>/scripts/beatcut.jsx" --args "{\"csv\": \"C:/edit/beats.csv\", \"mode\": \"cut\", \"every\": 2}"
```
Arguments:
- `csv` (required when an agent runs it; by hand a dialog opens)
- `mode`: `markers` (default, only marks) or `cut` (duplicates the selected layers between beats and turns the originals off)
- `every`: uses 1 of every N beats (2 = a cut every 2 beats)
- `offsetFrames`: moves every cut earlier (+) or later (−) by that many frames; the eye accepts a cut 1 to 2 frames before the beat
- `onSelectedLayer`: in markers mode, marks the selected layer instead of the comp
- `label`: marker text (default `beat`)

Videos resume where they stopped in the previous clip; when the media runs out, they loop back to the start. Stills fill the whole interval. Everything is one Ctrl+Z.

## Suggested flow
1. Run `markers` first and watch: are the markers on the right beats?
2. Adjust `every`/`offsetFrames` and run `cut` on a copy of the comp.
3. By hand: choose WHICH shot lands on which beat at key moments (drop, chorus), time remap and transitions.
