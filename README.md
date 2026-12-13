# ae-agent-kit

Agent skills and scripts that let coding agents (Claude Code, OpenAI Codex) drive **Adobe After Effects** on Windows: run ExtendScript and get JSON back, cut an edit on the beat, build lyric videos, and batch render with aerender, including WebM with alpha.

[Português (Brasil)](README.pt-BR.md)

## What's inside

| Skill | What it does |
|---|---|
| `ae-run-jsx` | Runs a `.jsx` in the open After Effects (`AfterFX.exe -r`) and returns the script's result as JSON. Every other skill builds on it. |
| `ae-beatcut` | Detects beats with librosa and either drops markers on them or spreads selected clips/panels across them. |
| `ae-kinetic-type` | Turns timed lyrics (`.lrc` or TSV) into one animated text layer per line: `pop`, `typewriter` or `slide`, with optional snapping to beats. |
| `ae-batch-render` | Queues comps by selection, name prefix or folder, writes an aerender `.bat`, renders headless and converts to VP9 WebM with alpha. |

```
skills/<skill>/SKILL.md        instructions the agent reads
skills/<skill>/scripts/        the .jsx and .py files it runs
skills/ae-run-jsx/references/  ES3 rules and a script template
examples/                      small inputs to try things out
tests/                         Node tests against a mocked AE, plus Python tests
install.py                     copies the skills to where your agent looks for them
```

## Install

Requirements: Windows with After Effects, Python 3.9+, and for beat detection `pip install librosa soundfile`. FFmpeg on PATH for WebM output.

```bash
git clone https://github.com/thejoaomoura/ae-agent-kit
cd ae-agent-kit
python install.py                  # Claude Code (~/.claude/skills) and Codex (~/.agents/skills)
python install.py --target codex   # or just one of them
python install.py --dry-run        # see what it would copy
```

Then, in After Effects: **Edit > Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network**. Without it, results can't come back to the agent.

## Use

Ask your agent in plain words, for example:

- "Mark the beats of `song.mp3` on the open comp, then cut the selected clips every 2 beats."
- "Make a vertical lyric video from `lyrics.lrc` with the pop style, snapped to the beats."
- "Queue every comp starting with `AL_` with the alpha template and give me WebM files."

In Codex you can also call a skill directly, like `$ae-beatcut`. You can run the scripts without an agent too:

```bash
python skills/ae-run-jsx/scripts/ae_run.py skills/ae-beatcut/scripts/beatcut.jsx --args-file examples/args_beatcut.json
```

Or inside AE: **File > Scripts > Run Script File...** and pick the `.jsx` (a file dialog asks for the input).

## How it works

`ae_run.py` writes a small wrapper `.jsx` that sets `$.global.AE_ARGS`, runs your script with `$.evalFile` inside `try/catch`, and writes `$.global.AE_RESULT` to a JSON file. It launches `AfterFX.exe -r wrapper.jsx`, which runs in the already open instance, waits for the JSON and prints it. Exit codes: 0 ok, 1 script error, 2 AE not found or no answer.

Scripts follow one contract (see `skills/ae-run-jsx/SKILL.md`): ES3 only, pure functions inside a namespace, one undo group per run, and no dialogs when called by an agent.

## Tests

No After Effects needed. The `.jsx` files are parsed as ES3 and run end to end in a mocked AE object model.

```bash
npm install && npm test                               # ExtendScript tests (Node 18+)
python -m unittest discover -s tests -p "test_*.py"   # Python tests (needs numpy, librosa, soundfile; ffmpeg optional)
```

## Related projects

- [Dakkshin/after-effects-mcp](https://github.com/Dakkshin/after-effects-mcp): an MCP server for After Effects. Good for inspecting and editing the open project from any MCP client; this kit focuses on ready-made editing workflows and headless rendering.
- [kumoproductions/mcp-aftereffects](https://github.com/kumoproductions/mcp-aftereffects)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE). After Effects is a trademark of Adobe; this project is not affiliated with Adobe.
