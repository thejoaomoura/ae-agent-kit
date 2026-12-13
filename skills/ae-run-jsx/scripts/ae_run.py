#!/usr/bin/env python3
"""ae_run.py — runs a .jsx in the open After Effects and returns the result as JSON.

It is the bridge between a coding agent (Claude Code, Codex) and AE on Windows:
    python ae_run.py beatcut.jsx --args "{\"csv\": \"C:/edit/beats.csv\", \"mode\": \"cut\"}"
    python ae_run.py batch_render.jsx --args-file args.json --timeout 900

How it works:
  1. Writes a "wrapper" .jsx that sets $.global.AE_ARGS, runs the script with $.evalFile
     inside try/catch and writes $.global.AE_RESULT to a .json file.
  2. Calls  AfterFX.exe -r wrapper.jsx  (runs in the open instance; if AE is closed, it starts).
  3. Waits for the .json, prints it and exits with code 0 (ok) or 1 (script error).

Required in AE: Edit > Preferences > Scripting & Expressions >
"Allow Scripts to Write Files and Access Network" turned on.

Optional variable: AE_AFTERFX = full path of AfterFX.exe.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

# Minimal ES3 JSON serializer (ExtendScript has no JSON object).
JSX_STRINGIFY = r"""
function __aeStringify(v) {
    var t = typeof v, i, parts;
    if (v === null || v === undefined) { return "null"; }
    if (t === "number") { return isFinite(v) ? String(v) : "null"; }
    if (t === "boolean") { return v ? "true" : "false"; }
    if (t === "string") {
        return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")
                      .replace(/\r/g, "\\r").replace(/\t/g, "\\t") + '"';
    }
    if (v instanceof Array) {
        parts = [];
        for (i = 0; i < v.length; i++) { parts.push(__aeStringify(v[i])); }
        return "[" + parts.join(",") + "]";
    }
    if (t === "object") {
        parts = [];
        for (var k in v) { if (v.hasOwnProperty(k)) { parts.push(__aeStringify(String(k)) + ":" + __aeStringify(v[k])); } }
        return "{" + parts.join(",") + "}";
    }
    return __aeStringify(String(v));
}
"""


def to_jsx_path(p: Path) -> str:
    """Path with forward slashes, which ExtendScript accepts on Windows."""
    return str(p).replace("\\", "/")


def build_wrapper(script: Path, args: dict, result_file: Path) -> str:
    """Wrapper .jsx text. json.dumps(ensure_ascii=True) yields a valid ES3 JS literal."""
    args_literal = json.dumps(args, ensure_ascii=True)
    script_lit = json.dumps(to_jsx_path(script), ensure_ascii=True)
    result_lit = json.dumps(to_jsx_path(result_file), ensure_ascii=True)
    return (
        JSX_STRINGIFY
        + "\n(function () {\n"
        + f"    $.global.AE_ARGS = {args_literal};\n"
        + "    $.global.AE_RESULT = undefined;\n"
        + "    var res;\n"
        + "    try {\n"
        + f"        $.evalFile(new File({script_lit}));\n"
        + "        res = $.global.AE_RESULT;\n"
        + "        if (res === undefined) { res = { ok: true, message: 'script finished without AE_RESULT' }; }\n"
        + "    } catch (e) {\n"
        + "        res = { ok: false, message: String(e), line: e.line };\n"
        + "    }\n"
        + f"    var out = new File({result_lit});\n"
        + "    out.encoding = 'UTF-8';\n"
        + "    if (out.open('w')) { out.write(__aeStringify(res)); out.close(); }\n"
        + "    $.global.AE_ARGS = undefined;\n"
        + "    $.global.AE_RESULT = undefined;\n"
        + "})();\n"
    )


def find_afterfx() -> Path | None:
    env = os.environ.get("AE_AFTERFX")
    if env and Path(env).exists():
        return Path(env)
    patterns = [
        r"C:\Program Files\Adobe\Adobe After Effects *\Support Files\AfterFX.exe",
        r"C:\Program Files\Adobe\Adobe After Effects (Beta)\Support Files\AfterFX.exe",
    ]
    found: list[str] = []
    for pat in patterns:
        found.extend(glob.glob(pat))
    return Path(sorted(found)[-1]) if found else None   # the newest version (alphabetical order of the year)


def work_dir() -> Path:
    base = Path(tempfile.gettempdir()) / "ae_run"
    if " " in str(base):                                  # -r breaks with spaces in the path
        base = Path(Path.home().anchor or "C:\\") / "ae_run"
    base.mkdir(parents=True, exist_ok=True)
    return base


def run(script: Path, args: dict, timeout: float = 600, afterfx: Path | None = None,
        poll: float = 0.5) -> dict:
    script = script.resolve()
    if not script.exists():
        raise FileNotFoundError(script)
    exe = afterfx or find_afterfx()
    if exe is None:
        raise FileNotFoundError("AfterFX.exe not found. Set AE_AFTERFX to its full path.")
    wd = work_dir()
    tag = uuid.uuid4().hex[:8]
    wrapper = wd / f"wrap_{tag}.jsx"
    result_file = wd / f"result_{tag}.json"
    wrapper.write_text(build_wrapper(script, args, result_file), encoding="utf-8")

    subprocess.Popen([str(exe), "-r", str(wrapper)])
    deadline = time.time() + timeout
    while time.time() < deadline:
        if result_file.exists() and result_file.stat().st_size > 0:
            time.sleep(0.2)                                # let AE finish closing the file
            data = json.loads(result_file.read_text(encoding="utf-8"))
            for f in (wrapper, result_file):
                try:
                    f.unlink()
                except OSError:
                    pass
            return data
        time.sleep(poll)
    raise TimeoutError(f"No answer from AE in {timeout:.0f}s. Is a dialog open in AE? "
                       f"Is 'Allow Scripts to Write Files' turned on? Wrapper: {wrapper}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Runs a .jsx in After Effects and prints the JSON result")
    ap.add_argument("script", type=Path)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--args", default="{}", help="JSON with the script arguments")
    g.add_argument("--args-file", type=Path, help=".json file with the arguments")
    ap.add_argument("--timeout", type=float, default=600)
    ap.add_argument("--print-wrapper", action="store_true", help="only print the generated wrapper, without calling AE")
    a = ap.parse_args(argv)

    args = json.loads(a.args_file.read_text(encoding="utf-8")) if a.args_file else json.loads(a.args)
    if a.print_wrapper:
        print(build_wrapper(a.script.resolve(), args, work_dir() / "result_PREVIEW.json"))
        return 0
    try:
        res = run(a.script, args, timeout=a.timeout)
    except (FileNotFoundError, TimeoutError) as e:
        print(json.dumps({"ok": False, "message": str(e)}, ensure_ascii=False))
        return 2
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
