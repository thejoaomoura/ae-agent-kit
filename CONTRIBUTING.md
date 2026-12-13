# Contributing

Thanks for helping. Issues and pull requests are welcome, in English or Portuguese.

## Reporting a bug
Open an issue with your After Effects version, Windows version, the command or prompt you used, and the JSON result or error `ae_run.py` printed.

## Making a change
1. Fork the repo and create a branch.
2. Follow the rules in [AGENTS.md](AGENTS.md), especially ES3 for `.jsx` files.
3. Run the tests:
   ```bash
   npm install && npm test
   python -m unittest discover -s tests -p "test_*.py"
   ```
4. If you could test in a real After Effects, say which version in the pull request. The mocked AE catches a lot, but not everything.
5. Add a line to `CHANGELOG.md` under "Unreleased".

## Ideas that would help
- More end-to-end cases in `tests/ae_mock.js` for AE behaviors that break scripts.
- New skills for repetitive AE work (subtitles from SRT, auto-reframe to 9:16, precomp cleanup).
- macOS support for `ae_run.py` (AppleScript `DoScriptFile` instead of `AfterFX.exe -r`).
