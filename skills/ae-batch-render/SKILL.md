---
name: ae-batch-render
description: Exports many After Effects comps in batch. Queues comps by selection, name prefix (e.g. AL_) or Project panel folder into the Render Queue with templates and consistent names (batch_render.jsx), writes a .bat with aerender, renders without opening the UI (render_aerender.py), and converts to VP9 WebM with alpha through FFmpeg. Use when the user asks for batch export, the render queue, aerender, background rendering, or transparent WebM overlays.
metadata:
  short-description: Batch render AE comps, aerender and WebM with alpha
---

# Batch export in After Effects

## Option A: inside AE (Render Queue)
```bash
python "<skill ae-run-jsx>/scripts/ae_run.py" "<skill>/scripts/batch_render.jsx" --args "{\"select\": \"prefix\", \"prefix\": \"AL_\", \"outDir\": \"D:/renders\", \"omTemplate\": \"High Quality with Alpha\", \"suffix\": \"_v01\"}"
```
- `select`: `selected` (comps selected in the Project panel), `prefix` (+ `prefix`) or `folder` (+ `folder`, the folder name in the Project panel)
- `omTemplate` / `rsTemplate`: exact template names; if they do not exist, the error lists the available ones
- `skipQueued` (default true): does not duplicate what is already queued
- `render`: true renders right away (blocks AE until done); default false
- `writeBat` (default true): writes `render_aerender.bat` next to the .aep with one aerender line per comp

## Option B: outside AE (aerender)
Save the project first (aerender reads the .aep from disk).
```bash
python "<skill>/scripts/render_aerender.py" -p D:/projects/brand.aep -c AL_SUB -c AL_LIKE -o D:/renders --om "High Quality with Alpha" --webm
python "<skill>/scripts/render_aerender.py" -p D:/projects/x.aep --queue      # renders the queue saved in the project
python "<skill>/scripts/render_aerender.py" ... --dry-run                     # only prints the commands
```
It uses `-mfr ON 90` (Multi-Frame Rendering), `-continueOnMissingFootage` and `-v ERRORS_AND_PROGRESS`. Optional variable `AE_AERENDER` with the path of aerender.exe.

## WebM with transparency
AE does not export WebM natively. Render to ProRes 4444 or PNG with alpha (`High Quality with Alpha`) and use `--webm`, which runs:
`ffmpeg -i in.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 30 -row-mt 1 -auto-alt-ref 0 -an out.webm`

## When to do it by hand
A single render, or while you are still tuning the output template: use the normal Render Queue. Batching pays off from 3 comps up, or when the same export repeats every week.
