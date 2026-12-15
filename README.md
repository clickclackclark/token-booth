# Token Booth

An always-on-top desktop widget that shows how many tokens your AI coding agents
use: today, over the last 7 days, and against your plan limits. There's no setup:
it finds the agents already installed on your machine and reads the usage they
already record.

<p>
  <img src="docs/nebula-expanded.png" width="340" alt="Token Booth expanded: a session gauge at 64%, 37M tokens today, 170M over 7 days, and rows for Claude Code, Codex and Cursor" />
  <img src="docs/nebula-compact.png" width="280" alt="Token Booth compact: 37M tokens today and 64% of the session limit" />
</p>

<sub>The default Nebula skin, rendered from the test fixture.</sub>

## Supported agents

| Agent           | What Token Booth reads                                                       | Shows                                              |
| --------------- | ---------------------------------------------------------------------------- | -------------------------------------------------- |
| **Claude Code** | Session transcripts in `~/.claude/projects/`, plus `claude -p /usage` every 5 minutes | Tokens by type, model, sessions, 5-hour and weekly plan limits |
| **Codex CLI**   | Session logs in `~/.codex/sessions/`                                          | Tokens, model, sessions, rate-limit windows         |
| **Cursor**      | Detected only: Cursor keeps no token counts on disk                           | Listed as "No local token data"                     |

An agent is detected if its data folder exists or its CLI is on your `PATH`.
`CLAUDE_CONFIG_DIR` and `CODEX_HOME` are honoured.

## Install and run

Requires macOS and Node 22 or later. Windows and Linux are untested.

```bash
git clone https://github.com/samanthajeet/token-booth
cd token-booth
npm install
npm run dev
```

The widget appears in the top-right corner of your screen, and **◉** appears in
the menu bar. That's the whole setup.

- **Drag** the widget anywhere; it remembers where you put it.
- **Hover** to show the collapse (–) and hide (×) buttons.
- Click **◉** in the menu bar to show or hide the widget, switch between compact
  and expanded views, choose a skin, or turn always-on-top off.

A packaged `.app` / DMG is on the roadmap. Until then, `npm run dev` is how you
run it.

## Privacy

- **Read-only.** Token Booth never writes to your agents' files or settings, and
  installs no hooks.
- **Local only.** Nothing is sent anywhere. Skins can't make network requests;
  the page's Content Security Policy blocks them, and CI rejects skins that try.
- **`claude -p /usage`** is answered by the Claude Code CLI itself. It makes no
  model call and uses no tokens.

## Skins

Every pixel of the widget comes from a **skin**, and anyone can contribute one by
opening a PR. Start with **[SKINS.md](SKINS.md)**: it covers the data you get, the
design guidelines and the rules CI checks.

## Development

| Command                  | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| `npm run dev`            | Runs the app with hot reload.                                        |
| `npm run check`          | Type-checks, runs the tests and validates every skin. CI runs this.  |
| `npm run screenshots`    | Renders every skin in both sizes from `test/fixtures/snapshot.json` into `screenshots/`. |
| `npm run build`          | Builds to `out/`.                                                    |

### How it fits together

```
src/main/adapters/   one adapter per agent: detect() and read(), read-only
src/main/index.ts    the window, menu bar item, settings and a 10-second refresh
src/preload/         the narrow bridge between the app and the widget page
src/shared/skin-api.ts   the data contract skins receive (the only API skins see)
src/renderer/        loads skins, wraps them in the window chrome and an error boundary
skins/<id>/          one folder per skin
```

Adapters read transcripts incrementally. The first scan of a week of history
takes about a second, and each refresh after that reads only new lines.

### Adding an agent

Write an adapter in `src/main/adapters/` that implements `AgentAdapter`
(`detect()` and `read()`), list it in `createAdapters()`, and add parser tests
with fixture lines in `test/`. Adapters must stay read-only and must not need an
API key to show *something*.

## Roadmap

- Packaged, signed `.app` and a Homebrew cask
- API spend from the OpenAI, Anthropic and xAI usage APIs (opt-in; needs an admin key, stored in the Keychain)
- Live agent state (working / waiting for approval) through opt-in Claude Code hooks
- More agents: Gemini CLI, Aider, Copilot CLI

## License

[MIT](LICENSE)
