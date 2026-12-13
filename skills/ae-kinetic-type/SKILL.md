---
name: ae-kinetic-type
description: Builds kinetic typography or a lyric video in After Effects from timed lyrics (.lrc or TSV), one text layer per line, with pop, typewriter or slide animation, easing, and optional snapping to the beats of a CSV. Use when the user asks for a lyric video, animated lyrics, kinetic type, or animated captions synced to music in AE.
metadata:
  short-description: Lyric video and kinetic type in AE from timed lyrics
---

# Kinetic typography in After Effects

## Input
Timed lyrics in one of these formats (UTF-8):
- LRC: `[00:12.40]line text` (tags like `[ar:...]` are ignored; a line ends where the next one starts)
- TSV or `|`: `start<TAB>end<TAB>text` or `start|text` (times in seconds or mm:ss.xx)

To get the times: transcribe the song with timestamps (Whisper with word timestamps), or listen and note them by hand; in AE, pressing `*` on the numeric keypad during preview adds markers that help. Do not copy copyrighted lyrics into public files.

## Run
```bash
python "<skill ae-run-jsx>/scripts/ae_run.py" "<skill>/scripts/kinetic_typography.jsx" --args-file args.json
```
Example `args.json`:
```json
{"lyrics": "C:/edit/lyrics.lrc", "style": "pop", "font": "Arial-BoldMT", "fontSize": 120,
 "color": [1, 1, 1], "maxChars": 22, "beatsCsv": "C:/edit/beats.csv", "snapTolerance": 0.12,
 "newComp": {"name": "KINETIC_LYRICS", "width": 1080, "height": 1920, "fps": 30}}
```
- `style`: `pop` (scale 60→108→100% with overshoot), `typewriter` (reveals letter by letter with a Range Selector), `slide` (reveals while rising 60 px)
- `font`: the font's PostScript name (e.g. `Montserrat-Black`). Find it with a .jsx that reads `layer.text.sourceText.value.font` from an already styled layer.
- `beatsCsv` + `snapTolerance`: pulls a line's start to the nearest beat when it is less than X s away (use the CSV from the ae-beatcut skill)
- without `newComp`, it uses the open comp

## After the script (by hand)
Adjust highlight words (color, size), change the style on specific lines, add motion blur and effects. The script delivers the synced base; the finish is yours.
