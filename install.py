"""install.py — copies the skills in this repo to where coding agents look for them.

    python install.py                    # both Claude Code and Codex
    python install.py --target claude    # ~/.claude/skills
    python install.py --target codex     # ~/.agents/skills
    python install.py --dest D:/my/skills --force
    python install.py --dry-run          # only prints what it would do

An existing skill folder with the same name is left alone unless you pass --force.
Only the standard library is used, so it runs on any Python 3.9+.
"""
from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent
SKILLS_DIR = REPO / "skills"
TARGETS = {
    "claude": Path(".claude") / "skills",
    "codex": Path(".agents") / "skills",
}
IGNORE = shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store")


def find_skills(skills_dir: Path = SKILLS_DIR) -> list[Path]:
    """Every folder under skills/ that holds a SKILL.md, sorted by name."""
    return sorted(p for p in skills_dir.iterdir() if (p / "SKILL.md").is_file())


def destinations(target: str, home: Path, dest: Path | None) -> list[Path]:
    if dest is not None:
        return [dest]
    names = ["claude", "codex"] if target == "both" else [target]
    return [home / TARGETS[n] for n in names]


def plan(skills: list[Path], dests: list[Path], force: bool) -> list[tuple[str, Path, Path]]:
    """List of (action, source, destination). action is copy, replace or skip. Pure, testable."""
    steps = []
    for d in dests:
        for s in skills:
            out = d / s.name
            if out.exists():
                steps.append(("replace" if force else "skip", s, out))
            else:
                steps.append(("copy", s, out))
    return steps


def apply(steps: list[tuple[str, Path, Path]]) -> None:
    for action, src, out in steps:
        if action == "skip":
            continue
        if action == "replace":
            shutil.rmtree(out)
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src, out, ignore=IGNORE)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Install the After Effects skills for Claude Code and/or Codex")
    ap.add_argument("--target", choices=["claude", "codex", "both"], default="both")
    ap.add_argument("--dest", type=Path, help="install into this folder instead (overrides --target)")
    ap.add_argument("--force", action="store_true", help="replace skills that are already installed")
    ap.add_argument("--dry-run", action="store_true", help="only print what would happen")
    ap.add_argument("--home", type=Path, default=Path.home(), help=argparse.SUPPRESS)
    a = ap.parse_args(argv)

    skills = find_skills()
    if not skills:
        print("No skills found in", SKILLS_DIR, file=sys.stderr)
        return 1
    steps = plan(skills, destinations(a.target, a.home, a.dest), a.force)
    for action, _src, out in steps:
        note = "  (already there, use --force to replace)" if action == "skip" else ""
        print(f"{action:8} {out}{note}")
    if a.dry_run:
        print("Dry run: nothing was copied.")
        return 0
    apply(steps)
    done = sum(1 for s in steps if s[0] != "skip")
    print(f"Installed {done} skill folder(s). Restart your agent so it picks them up.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
