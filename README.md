# Token Booth

An always-on-top desktop widget that shows how many tokens your AI coding agents
use: today, over the last 7 days, and against your plan limits. There's no setup:
it finds the agents already installed on your machine and reads the usage they
already record.

<p>
  <img src="docs/neon-hud-expanded-summary.png" width="420" alt="Token Booth expanded: rings for Claude Code at 64% and Codex at 41% of their 5-hour limits, 37M tokens today, and 170M over the last 7 days. Each agent row opens its details" />
  <img src="docs/neon-hud-expanded-details.png" width="420" alt="The card flipped to Claude Code: 5-hour limit 64%, weekly 21%, token share by model, 4 sessions, 281 tool calls, 96% cache hit, and tokens per hour" />
</p>
<p>
  <img src="docs/receipt-compact-summary.png" width="270" alt="The compact card in the Receipt skin: one line item per agent with its limit bar, and 37M tokens today" />
  <img src="docs/terminal-expanded-settings.png" width="420" alt="Settings in the Terminal skin: toggles for reset times and always on top, and the skin list" />
</p>

<sub>Neon HUD, Receipt and Terminal, rendered from the test fixture.</sub>

## Supported agents

| Agent           | What Token Booth reads                                                       | Shows                                              |
| --------------- | ---------------------------------------------------------------------------- | -------------------------------------------------- |
| **Claude Code** | Session transcripts in `~/.claude/projects/`, plus `claude -p /usage` every 5 minutes | Tokens by type, models, sessions, tool calls, 5-hour and weekly plan limits |
| **Codex CLI**   | Session logs in `~/.codex/sessions/`                                          | Tokens by type, model, plan, sessions, tool calls, rate-limit windows |
| **GitHub Copilot** | Copilot Chat's session files in VS Code's storage (`~/Library/Application Support/Code/User/`) | Prompt and output tokens, models, sessions, tool calls. Copilot records no cache split or quota, so no limit bar |
| **Grok Build** (formerly Cursor) | The `grok` CLI's session usage in `~/.grok/agent-host/sessions/`, plus `grok usage --json` every 5 minutes | Tokens by type, models and sessions from the CLI, and the plan limit (monthly on Team plans) with its reset. Chats in the Grok Build app record no tokens, so they count only toward the limit |
An agent appears once its own logs on your machine have recorded tokens in the
last 7 days, or once it reports a plan limit. If you haven't used one this week,
it stays hidden until you do.
`CLAUDE_CONFIG_DIR` and `CODEX_HOME` are honoured.

Grok Build needs the `grok` CLI (`curl -fsSL https://x.ai/cli/unified/install.sh | bash`),
signed in once. The older `cursor-agent` CLI has no usage command. The Copilot
CLI doesn't store token counts on disk, so it isn't shown.

## Install

For Macs with Apple Silicon (M1 or later). There are two ways to install it.

### In Terminal (quickest)

```bash
curl -fsSL https://raw.githubusercontent.com/samanthajeet/token-booth/main/install.sh | bash
```

This downloads the latest release, puts **Token Booth** in **Applications** and
opens it. macOS doesn't block apps installed this way, so there are no extra
steps. [Read the script](install.sh) first if you like.

### From the DMG

1. **[Download Token-Booth.dmg](https://github.com/samanthajeet/token-booth/releases/latest/download/Token-Booth.dmg)**,
   open it, and drag **Token Booth** into **Applications**.
2. Open Token Booth. macOS shows *"Token Booth" Not Opened*, with **Move to
   Trash** and **Done**. Click **Done**. (This happens because the app isn't
   signed with a paid Apple Developer ID; it isn't damaged.)
3. Open **System Settings → Privacy & Security** and scroll down to
   **Security**. Next to *"Token Booth" was blocked to protect your Mac*,
   click **Open Anyway**.
4. In the dialog that appears, click **Open Anyway** again and enter your
   password or use Touch ID.

You only do this once. If **Open Anyway** isn't there, open Token Booth again
and go straight back to Privacy & Security: the button only appears for a while
after a blocked launch.

Either way, the widget appears in the top-right corner of your screen, and
**◉** appears in the menu bar. It finds the agents you already use.

### Updating

When a new version is out, a dot appears on the settings gear and **Update
available** appears in the ◉ menu. Settings shows both ways to update: copy the
Terminal command above and run it again (no security prompts), or download the
new DMG, replace the app, and go through **Open Anyway** once more.

## Using it

- **Drag** the widget anywhere; it remembers where you put it.
- **Click an agent's row** to flip the card to that agent's limits, models and
  activity. Click **All agents** to flip back.
- **Hover** to show the controls under the card: compact or expanded, and
  settings. In compact, the summary card shrinks to fit your agents, and grows
  back for details and settings.
- **Settings**: hover the widget and click the sliders button under the card,
  or choose **◉ → Settings…** in the menu bar. It has the skin picker and
  toggles for reset times, always-on-top and launch at login.
- Click **◉** in the menu bar to show or hide the widget, or to quit.

## Privacy

- **Read-only.** Token Booth never writes to your agents' files or settings, and
  installs no hooks.
- **Your usage stays on your Mac.** Token counts, limits and logs are never
  sent anywhere. Skins can't make network requests; the page's Content Security
  Policy blocks them, and CI rejects skins that try.
- **One update check a day.** Token Booth asks GitHub for the latest release
  version, which sends nothing but the request itself (GitHub sees your IP
  address). Turn it off in Settings with **Check for updates**.
- **`claude -p /usage`** and **`grok usage --json`** are answered by each
  agent's own CLI, with its own sign-in. They make no model call and use no
  tokens or credits, and Token Booth never sees either sign-in.

## Skins

Every pixel of the widget comes from a **skin**, and anyone can contribute one by
opening a PR. Start with **[SKINS.md](SKINS.md)**: it covers the data you get, the
design guidelines and the rules CI checks.

## Development

| Command                  | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| `npm run dev`            | Runs the app with hot reload.                                        |
| `npm run check`          | Type-checks, runs the tests and validates every skin. CI runs this.  |
| `npm run screenshots`    | Renders every skin, in both sizes, on the front, back and settings page, from `test/fixtures/snapshot.json` into `screenshots/`. |
| `npm run build`          | Builds to `out/`.                                                    |
| `npm run dist`           | Builds `dist/Token Booth.app` and `dist/Token-Booth.dmg`.            |

### Running from source

Requires macOS and Node 22 or later.

```bash
git clone https://github.com/samanthajeet/token-booth
cd token-booth
npm install
npm run dev
```

To see the update notice, pretend to be an older version (from source only):

```bash
TOKEN_BOOTH_PRETEND_VERSION=0.0.1 npm run dev
```

### Releasing

1. Bump `version` in `package.json` and commit it.
2. Tag that commit `v<version>` and push the tag:
   `git tag v0.2.0 && git push origin v0.2.0`.

The [Release workflow](.github/workflows/release.yml) checks the tag matches
`package.json`, runs `npm run check`, builds the DMG on a macOS runner, and
publishes a GitHub release with the DMG and the install steps from
[`.github/release-notes.md`](.github/release-notes.md). The app is ad-hoc signed,
not notarized, which is why first launch needs **Open Anyway**.

### How it fits together

```
src/main/adapters/   one adapter per agent: detect() and read(), read-only
src/main/index.ts    the window, menu bar item, settings and a 10-second refresh
src/preload/         the narrow bridge between the app and the widget page
src/shared/skin-api.ts   the data contract skins receive (the only API skins see)
src/renderer/        loads skins; draws the flip, settings page, control bar and error boundary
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

- A signed and notarized app (no Open Anyway step), auto-updates and a Homebrew cask
- API spend from the OpenAI, Anthropic and xAI usage APIs (opt-in; needs an admin key, stored in the Keychain)
- Live agent state (working / waiting for approval) through opt-in Claude Code hooks
- More agents with local usage data: Gemini CLI, OpenCode, Amp, Cline

## License

[MIT](LICENSE)
