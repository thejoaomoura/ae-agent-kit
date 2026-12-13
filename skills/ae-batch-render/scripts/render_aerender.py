#!/usr/bin/env python3
"""render_aerender.py — renders comps with aerender (without opening the UI) and,
if asked, converts the result to VP9 WebM with transparency (stream overlays).

Examples:
    # Three comps, an alpha template, then WebM with alpha:
    python render_aerender.py -p D:/projects/brand.aep -c AL_SUB -c AL_DONATION -c AL_RAID \
        --om "High Quality with Alpha" -o D:/renders --webm

    # Everything already in the saved project's Render Queue:
    python render_aerender.py -p D:/edit/project.aep --queue

    # Only print the commands, run nothing:
    python render_aerender.py -p project.aep -c COMP_A --dry-run

Requirements: After Effects installed (aerender.exe), FFmpeg on PATH for --webm.
aerender reads the .aep from DISK: save the project first.
"""
from __future__ import annotations

import argparse
import glob
import os
import shutil
import subprocess
import sys
from pathlib import Path


def find_aerender() -> Path | None:
    env = os.environ.get("AE_AERENDER")
    if env and Path(env).exists():
        return Path(env)
    hits = sorted(glob.glob(r"C:\Program Files\Adobe\Adobe After Effects *\Support Files\aerender.exe"))
    return Path(hits[-1]) if hits else None


def aerender_cmd(aerender: Path, project: Path, comp: str | None, out: Path | None,
                 om: str | None = None, rs: str | None = None, mfr: int = 90,
                 log: Path | None = None) -> list[str]:
    """aerender argument list (no shell, so spaces in names break nothing)."""
    cmd = [str(aerender), "-project", str(project)]
    if comp:
        cmd += ["-comp", comp]
    if rs:
        cmd += ["-RStemplate", rs]
    if om:
        cmd += ["-OMtemplate", om]
    if out:
        cmd += ["-output", str(out)]
    if mfr > 0:
        cmd += ["-mfr", "ON", str(mfr)]
    cmd += ["-v", "ERRORS_AND_PROGRESS", "-continueOnMissingFootage"]
    if log:
        cmd += ["-log", str(log)]
    return cmd


def webm_alpha_cmd(src: Path, dst: Path, crf: int = 30) -> list[str]:
    """FFmpeg: video with alpha (ProRes 4444, PNG in .mov etc.) -> VP9 WebM with alpha (yuva420p)."""
    return ["ffmpeg", "-y", "-i", str(src),
            "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p",
            "-b:v", "0", "-crf", str(crf), "-row-mt", "1", "-auto-alt-ref", "0",
            "-an", str(dst)]


def safe_name(s: str) -> str:
    for ch in '\\/:*?"<>|':
        s = s.replace(ch, "_")
    return s.strip()


def plan(project: Path, comps: list[str], out_dir: Path | None, ext: str, om: str | None,
         rs: str | None, aerender: Path, queue: bool, webm: bool, mfr: int) -> list[list[str]]:
    """Every command that will run, in order. Pure function, testable."""
    cmds: list[list[str]] = []
    if queue:
        cmds.append(aerender_cmd(aerender, project, None, None, om, rs, mfr))
        return cmds
    for c in comps:
        out = (out_dir / f"{safe_name(c)}{ext}") if out_dir else None
        cmds.append(aerender_cmd(aerender, project, c, out, om, rs, mfr))
        if webm and out is not None:
            cmds.append(webm_alpha_cmd(out, out.with_suffix(".webm")))
    return cmds


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Batch render with aerender (+ WebM with alpha)")
    ap.add_argument("-p", "--project", type=Path, required=True)
    ap.add_argument("-c", "--comp", action="append", default=[], help="comp name (repeat for several)")
    ap.add_argument("--queue", action="store_true", help="render the Render Queue saved in the project")
    ap.add_argument("-o", "--out-dir", type=Path)
    ap.add_argument("--ext", default=".mov", help="extension the output template produces (default .mov)")
    ap.add_argument("--om", help="exact name of the Output Module template")
    ap.add_argument("--rs", help="exact name of the Render Settings template")
    ap.add_argument("--mfr", type=int, default=90, help="max %% of CPU for Multi-Frame Rendering (0 = off)")
    ap.add_argument("--webm", action="store_true", help="convert each output to VP9 .webm with alpha")
    ap.add_argument("--aerender", type=Path, help="path of aerender.exe (or the AE_AERENDER variable)")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)

    if not a.queue and not a.comp:
        ap.error("pass at least one -c COMP_NAME or --queue")
    if a.webm and not a.out_dir:
        ap.error("--webm needs -o FOLDER (to know where the .mov is)")
    aer = a.aerender or find_aerender() or Path("aerender.exe")
    if a.out_dir and not a.dry_run:
        a.out_dir.mkdir(parents=True, exist_ok=True)
    cmds = plan(a.project, a.comp, a.out_dir, a.ext, a.om, a.rs, aer, a.queue, a.webm, a.mfr)

    if a.dry_run:
        for c in cmds:
            print(subprocess.list2cmdline(c))
        return 0
    if a.webm and shutil.which("ffmpeg") is None:
        print("FFmpeg is not on PATH.", file=sys.stderr)
        return 2
    failures = 0
    for c in cmds:
        print(">>", subprocess.list2cmdline(c), flush=True)
        rc = subprocess.call(c)
        if rc != 0:
            failures += 1
            print(f"!! failed (code {rc})", file=sys.stderr)
    print(f"Done: {len(cmds) - failures}/{len(cmds)} commands without errors.")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
