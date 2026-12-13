"""Tests for the Python helpers.  Run:  python -m unittest discover -s tests -p "test_*.py" -v
Needs: numpy, librosa, soundfile (beats) and ffmpeg on PATH (WebM alpha test; skipped if missing).
"""
import csv
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
for sub in ("skills/ae-beatcut/scripts", "skills/ae-batch-render/scripts", "skills/ae-run-jsx/scripts"):
    sys.path.insert(0, str(ROOT / sub))

import numpy as np  # noqa: E402

import ae_run  # noqa: E402
import render_aerender as rr  # noqa: E402


def click_track(bpm=120.0, seconds=12.0, sr=22050, accent_every=4):
    """Synthetic metronome: a 10 ms click on every beat, louder on the 1st beat of the bar."""
    y = np.zeros(int(seconds * sr), dtype=np.float32)
    period = 60.0 / bpm
    n = int(seconds / period)
    click = np.sin(2 * np.pi * 1500 * np.arange(int(0.01 * sr)) / sr).astype(np.float32)
    for i in range(n):
        start = int(i * period * sr)
        amp = 1.0 if i % accent_every == 0 else 0.5
        y[start:start + len(click)] += amp * click[: max(0, len(y) - start)]
    return y, sr


class BeatsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            import librosa  # noqa: F401
        except ImportError:
            raise unittest.SkipTest("librosa not installed")
        import beats_from_audio as bfa
        cls.bfa = bfa

    def test_tempo_and_intervals_120bpm(self):
        y, sr = click_track(120)
        tempo, beats = self.bfa.detect_beats(y, sr)
        self.assertAlmostEqual(tempo, 120, delta=3)
        times = [b.time for b in beats]
        self.assertGreaterEqual(len(times), 18)
        gaps = np.diff(times)
        self.assertLess(abs(float(np.median(gaps)) - 0.5), 0.03)
        self.assertTrue(all(0 <= b.strength <= 1 for b in beats))
        self.assertIn("downbeat", [b.kind for b in beats])

    def test_onsets(self):
        y, sr = click_track(100, seconds=8)
        _, ons = self.bfa.detect_beats(y, sr, mode="onsets")
        self.assertGreaterEqual(len(ons), 12)
        self.assertEqual({o.kind for o in ons}, {"onset"})

    def test_cli_writes_csv_the_jsx_reads(self):
        import soundfile as sf
        y, sr = click_track(128, seconds=6)
        with tempfile.TemporaryDirectory() as d:
            wav = Path(d) / "musica teste.wav"
            sf.write(wav, y, sr)
            rc = self.bfa.main([str(wav), "--json", str(Path(d) / "b.json")])
            self.assertEqual(rc, 0)
            out = Path(d) / "musica teste.beats.csv"
            with out.open(encoding="utf-8") as fh:
                rows = list(csv.reader(fh))
            self.assertEqual(rows[0], ["time", "strength", "kind"])
            self.assertGreater(len(rows), 8)
            float(rows[1][0])
            data = json.loads((Path(d) / "b.json").read_text(encoding="utf-8"))
            self.assertAlmostEqual(data["tempo"], 128, delta=4)


class RunnerTest(unittest.TestCase):
    def test_wrapper_contains_args_and_paths(self):
        w = ae_run.build_wrapper(Path("C:/x/beatcut.jsx"), {"csv": "C:\\edição\\b.csv", "every": 2},
                                 Path("C:/tmp/r.json"))
        self.assertIn('$.global.AE_ARGS = {"csv": "C:\\\\edi\\u00e7\\u00e3o\\\\b.csv", "every": 2};', w)
        self.assertIn('$.evalFile(new File("C:/x/beatcut.jsx"))', w)
        self.assertNotIn("JSON.", w)

    def test_without_afterfx_exits_with_code_2(self):
        import os
        os.environ["AE_AFTERFX"] = "/does/not/exist/AfterFX.exe"
        with tempfile.NamedTemporaryFile(suffix=".jsx", delete=False) as f:
            f.write(b"// vazio")
        try:
            if ae_run.find_afterfx() is None:
                self.assertEqual(ae_run.main([f.name, "--args", "{}"]), 2)
        finally:
            Path(f.name).unlink()


class AerenderTest(unittest.TestCase):
    def test_plan_per_comp_with_webm(self):
        cmds = rr.plan(Path("D:/p/brand.aep"), ["AL_SUB", "AL:LIKE"], Path("D:/r"), ".mov",
                       "High Quality with Alpha", None, Path("aerender.exe"), queue=False, webm=True, mfr=90)
        self.assertEqual(len(cmds), 4)
        a = cmds[0]
        self.assertEqual(a[:5], ["aerender.exe", "-project", str(Path("D:/p/brand.aep")), "-comp", "AL_SUB"])
        self.assertIn("-OMtemplate", a)
        self.assertEqual(a[a.index("-mfr") + 1: a.index("-mfr") + 3], ["ON", "90"])
        self.assertTrue(cmds[2][a.index("-output") + 1].endswith("AL_LIKE.mov"))
        self.assertEqual(cmds[1][0], "ffmpeg")
        self.assertIn("yuva420p", cmds[1])

    def test_plan_whole_queue(self):
        cmds = rr.plan(Path("x.aep"), [], None, ".mov", None, None, Path("aerender.exe"), True, False, 0)
        self.assertEqual(len(cmds), 1)
        self.assertNotIn("-comp", cmds[0])
        self.assertNotIn("-mfr", cmds[0])

    def test_dry_run_cli(self):
        r = subprocess.run([sys.executable, str(ROOT / "skills/ae-batch-render/scripts/render_aerender.py"),
                            "-p", "D:/p/x.aep", "-c", "AL_SUB", "-c", "CENA 1", "-o", "D:/r",
                            "--aerender", "C:/AE/aerender.exe", "--dry-run"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        lines = r.stdout.strip().splitlines()
        self.assertEqual(len(lines), 2)
        self.assertIn('"CENA 1"', lines[1])


@unittest.skipIf(shutil.which("ffmpeg") is None, "ffmpeg missing")
class WebmAlphaTest(unittest.TestCase):
    def test_prores4444_to_webm_keeps_alpha(self):
        with tempfile.TemporaryDirectory() as d:
            src, dst = Path(d) / "AL_TESTE.mov", Path(d) / "AL_TESTE.webm"
            # Semi-transparent red square on a transparent background, 1 s, 480x1080.
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "color=c=red:s=480x1080:d=1,format=rgba,"
                            "geq=r=255:g=0:b=0:a='if(between(X,100,380)*between(Y,400,680),153,0)'",
                            "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", str(src)], check=True)
            subprocess.run(rr.webm_alpha_cmd(src, dst) + ["-loglevel", "error"], check=True)
            probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                    "stream=codec_name,width,height:stream_tags=alpha_mode", "-of", "json", str(dst)],
                                   capture_output=True, text=True, check=True)
            s = json.loads(probe.stdout)["streams"][0]
            self.assertEqual(s["codec_name"], "vp9")
            self.assertEqual((s["width"], s["height"]), (480, 1080))
            self.assertEqual(s.get("tags", {}).get("alpha_mode"), "1")
            # Decodes with libvpx-vp9 and checks the corner is transparent and the square is ~60% opaque.
            raw = subprocess.run(["ffmpeg", "-v", "error", "-c:v", "libvpx-vp9", "-i", str(dst), "-frames:v", "1",
                                  "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True, check=True).stdout
            px = np.frombuffer(raw, dtype=np.uint8).reshape(1080, 480, 4)
            self.assertLess(int(px[10, 10, 3]), 10)
            self.assertAlmostEqual(int(px[540, 240, 3]), 153, delta=12)


if __name__ == "__main__":
    unittest.main(verbosity=2)
