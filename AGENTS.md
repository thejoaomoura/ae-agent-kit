# Working on ae-agent-kit

Guidance for coding agents (and humans) changing this repo.

## Layout
- `skills/<name>/SKILL.md` is what an agent reads at run time. Keep the frontmatter `name` equal to the folder name and keep `description` specific about when to use the skill.
- `skills/<name>/scripts/` holds the only copy of each script. Don't duplicate scripts elsewhere.
- `tests/ae_mock.js` imitates the parts of the After Effects object model the scripts use. Extend it when a script needs more.

## Rules for .jsx files
- ExtendScript is ES3: no `JSON`, `let/const`, arrow functions, template strings, `Array.prototype.indexOf/forEach/map/filter`, `String.prototype.trim` or `Object.keys`. See `skills/ae-run-jsx/references/es3-rules.md`.
- Put logic in a namespace with pure functions, and run only when `typeof app !== "undefined"`.
- Read input from `$.global.AE_ARGS`, write `{ok, message, ...}` to `$.global.AE_RESULT`.
- Wrap changes in one `app.beginUndoGroup` / `endUndoGroup` with `try/finally`.
- Never open a dialog when `AE_ARGS` is set.

## Before you commit
```bash
npm install && npm test
python -m unittest discover -s tests -p "test_*.py"
```
Both must pass. Add a test for every new pure function and an end-to-end test in the mocked AE for every new script.

## Style
- User-facing strings and docs in English. `README.pt-BR.md` mirrors the README in Portuguese.
- Python: standard library where possible, type hints, no new heavy dependencies without discussion.
- Don't commit real project paths, client names or copyrighted lyrics in examples.
