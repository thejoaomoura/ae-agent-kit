---
name: ae-run-jsx
description: Runs ExtendScript (.jsx) in the open After Effects on Windows and reads the result back as JSON. Use whenever you need to write, edit or run an After Effects script, automate a repetitive AE task (layers, keyframes, markers, text, Render Queue), or when the user says "do this in After Effects with a script". Also says when to prefer an AE MCP server, aerender, or doing it by hand.
metadata:
  short-description: Run .jsx in After Effects and get JSON back
---

# Run ExtendScript in After Effects from a coding agent

## Before anything else
1. In AE: Edit > Preferences > Scripting & Expressions > **Allow Scripts to Write Files and Access Network** turned on (without it, no result comes back).
2. No dialog open in AE (a modal blocks `-r` until someone closes it).
3. If AfterFX.exe is not in the default place, set `AE_AFTERFX` to its full path.

## How to run
```bash
python "<this skill>/scripts/ae_run.py" path/script.jsx --args "{\"key\": \"value\"}"
python "<this skill>/scripts/ae_run.py" path/script.jsx --args-file args.json --timeout 900
python "<this skill>/scripts/ae_run.py" path/script.jsx --print-wrapper   # only prints it, does not call AE
```
The runner writes a wrapper that sets `$.global.AE_ARGS`, runs the script with `$.evalFile`, writes `$.global.AE_RESULT` to a .json file and prints it. Exit code: 0 = ok, 1 = the script returned an error, 2 = AE not found or no answer.

## The contract every new script follows
Start from `references/template.jsx`. Rules:
- **ES3**: no `JSON`, `Array.prototype.indexOf/forEach/map/filter`, `String.prototype.trim`, `let/const`, arrow functions, template strings or `Object.keys`. See `references/es3-rules.md`.
- All logic lives in a namespace (`var MY_SCRIPT = (function(){ ... return api; })();`) with pure functions you can test outside AE.
- The run block only executes when `typeof app !== "undefined"`; it reads arguments from `$.global.AE_ARGS`, writes `{ok, message, ...}` to `$.global.AE_RESULT`, and calls `alert` only when run by hand (no AE_ARGS).
- Every change happens inside `app.beginUndoGroup(...)` with `try/finally { app.endUndoGroup(); }`, so one Ctrl+Z undoes it all.
- Never open a dialog (`File.openDialog`, `confirm`, `prompt`) when AE_ARGS is set: the agent would wait forever.
- After `addProperty` on a group, keep the `propertyIndex` and look the property up again: old references become invalid.
- `setTemporalEaseAtKey` needs one `KeyframeEase` per dimension (Scale = 3, Opacity = 1, spatial Position = 1); influence must be between 0.1 and 100.

## Test before running in AE
```bash
npx -y acorn --ecma3 script.jsx > /dev/null && echo "ES3 ok"
```
For non-trivial logic, load the .jsx in Node with `vm` (without `app`, only the namespace is defined) and test the pure functions. The repo's `tests/ae_mock.js` is a mocked AE you can reuse.

## What to use when
| Situation | Tool |
|---|---|
| Change the open project (layers, keys, queue) | this runner or an AE MCP server |
| Render without opening the UI, in batch, overnight | `aerender` (skill ae-batch-render) |
| Inspect the project, ask "what's in this comp?" | an AE MCP server if installed (e.g. kumoproductions/mcp-aftereffects); otherwise a .jsx that returns JSON |
| A panel with buttons for a daily task | ScriptUI (.jsx in ScriptUI Panels). CEP is being phased out; UXP for AE plugins is still in beta |
| Creative timing or visual calls (cut rhythm, kerning, fine easing) | by hand, with the script doing the rough work |
