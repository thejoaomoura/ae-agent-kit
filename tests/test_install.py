"""Tests for install.py.  Run:  python -m unittest discover -s tests -p "test_*.py" -v"""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import install  # noqa: E402

EXPECTED = ["ae-batch-render", "ae-beatcut", "ae-kinetic-type", "ae-run-jsx"]


class InstallTests(unittest.TestCase):
    def test_finds_the_four_skills(self):
        self.assertEqual([p.name for p in install.find_skills()], EXPECTED)

    def test_every_skill_has_frontmatter_name_and_description(self):
        for p in install.find_skills():
            head = (p / "SKILL.md").read_text(encoding="utf-8").split("---")[1]
            self.assertIn(f"name: {p.name}\n", head, p.name)
            self.assertIn("description: ", head, p.name)

    def test_destinations(self):
        home = Path("/h")
        self.assertEqual(install.destinations("both", home, None),
                         [home / ".claude/skills", home / ".agents/skills"])
        self.assertEqual(install.destinations("codex", home, None), [home / ".agents/skills"])
        self.assertEqual(install.destinations("claude", home, Path("/x")), [Path("/x")])

    def test_installs_both_and_skips_existing_without_force(self):
        with tempfile.TemporaryDirectory() as d:
            home = Path(d)
            self.assertEqual(install.main(["--home", d]), 0)
            for sub in (".claude/skills", ".agents/skills"):
                for name in EXPECTED:
                    self.assertTrue((home / sub / name / "SKILL.md").is_file(), f"{sub}/{name}")
            self.assertFalse(list(home.rglob("__pycache__")))
            marker = home / ".claude/skills/ae-run-jsx/SKILL.md"
            marker.write_text("edited", encoding="utf-8")
            install.main(["--home", d, "--target", "claude"])
            self.assertEqual(marker.read_text(encoding="utf-8"), "edited")
            install.main(["--home", d, "--target", "claude", "--force"])
            self.assertNotEqual(marker.read_text(encoding="utf-8"), "edited")

    def test_dry_run_writes_nothing(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(install.main(["--home", d, "--dry-run"]), 0)
            self.assertEqual(list(Path(d).iterdir()), [])


if __name__ == "__main__":
    unittest.main()
