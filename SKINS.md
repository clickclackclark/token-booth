# Building a skin

A skin is the whole look of Token Booth's card: the front, which sums up every
agent, and the back, which the card flips to for one agent's details. You don't
need to touch the app. Your PR adds one folder under `skins/`, and CI checks it
against the rules on this page.

There are two ways to make one:

- **A theme** (5 minutes, no code): a `manifest.json` with your colours, fonts and
  corner radius, drawn by an existing skin's layout. Terminal is a theme on the
  Neon HUD layout.
- **A full skin**: your own React component and CSS, drawing both faces however
  you like. Neon HUD and Receipt are full skins.

- [Quick start: a theme](#quick-start-a-theme)
- [Quick start: a full skin](#quick-start-a-full-skin)
- [manifest.json](#manifestjson)
- [The theme](#the-theme)
- [The component](#the-component)
- [The data you get](#the-data-you-get)
- [Sizes and what the app draws](#sizes-and-what-the-app-draws)
- [Design guidelines](#design-guidelines)
- [Rules CI enforces](#rules-ci-enforces)
- [Opening the PR](#opening-the-pr)

## Quick start: a theme

```bash
git clone https://github.com/samanthajeet/token-booth && cd token-booth
npm install
cp -R skins/terminal skins/my-theme         # your skin's id: kebab-case
```

1. In `skins/my-theme/manifest.json`, set `id` to `my-theme`, fill in `name`,
   `author` (your GitHub handle) and `description`, and change the colours in
   `theme`. Keep `"layout": "neon-hud"`.
2. Run `npm run dev`, hover the widget, click the settings button under it, and
   pick your skin. Saving the manifest reloads the widget.
3. Run `npm run check` until it passes, then `npm run screenshots`.

## Quick start: a full skin

```bash
cp -R skins/neon-hud skins/my-skin
```

1. In `skins/my-skin/manifest.json`, set `id`, `name`, `author` and `description`.
2. Rename every CSS class and keyframe from `neon-hud-` to `my-skin-`, in both
   `index.tsx` and `style.css`.
3. Run `npm run dev` and choose your skin in settings. Saving a file reloads the
   widget.
4. Run `npm run check` until it passes, then `npm run screenshots`.

## manifest.json

| Field         | Rule                                                                  |
| ------------- | --------------------------------------------------------------------- |
| `id`          | Same as the folder name. Kebab-case, 2–32 characters.                 |
| `name`        | Shown in settings. 24 characters or fewer.                            |
| `author`      | Your GitHub handle.                                                   |
| `description` | One sentence, 140 characters or fewer.                                |
| `version`     | `1.0.0` to start. Bump it when you change the skin.                   |
| `apiVersion`  | The current `SKIN_API_VERSION` in `src/shared/skin-api.ts` (now `2`). |
| `theme`       | Required. See [The theme](#the-theme).                                |
| `layout`      | Theme-only skins: the id of the skin whose component draws yours.     |

## The theme

Every skin has a theme, including full skins. The app uses it to draw the
settings page and the controls under the card in your colours, and settings
shows the first three `agents` colours as your skin's swatch.

```json
"theme": {
  "dark": true,
  "surface": "#0c1222",
  "text": "#e8f0ff",
  "muted": "#8fa3c4",
  "accent": "#4fe3f0",
  "live": "#7df0a8",
  "agents": ["#ff9466", "#4fe3f0", "#b8a4ff", "#7df0a8"],
  "fontFamily": "-apple-system, 'SF Pro Display', system-ui, sans-serif",
  "monoFamily": "'SF Mono', ui-monospace, Menlo, monospace",
  "radius": 22
}
```

| Token        | CSS variable                  | Used for                                                  |
| ------------ | ----------------------------- | --------------------------------------------------------- |
| `dark`       | (class `tb-dark`/`tb-light`)  | Whether `surface` is dark.                                |
| `surface`    | `--tb-surface`                | The card background.                                      |
| `text`       | `--tb-text`                   | Body text and numbers. 4.5:1 against `surface`.           |
| `muted`      | `--tb-muted`                  | Labels and secondary text. 4.5:1 against `surface`.       |
| `accent`     | `--tb-accent`                 | Selected states, focus rings, buttons. 3:1 against `surface`. |
| `live`       | `--tb-live`                   | The "an agent is working" indicator.                      |
| `agents`     | `--tb-agent-0` … `--tb-agent-3` | One colour per agent: Claude Code, Codex, then the next two agents added. |
| `fontFamily` | `--tb-font`                   | Text.                                                     |
| `monoFamily` | `--tb-mono`                   | Numbers and labels.                                       |
| `radius`     | `--tb-radius`                 | Card corner radius in px, 0–40.                           |

A full skin should read these variables instead of hard-coding colours, so one
layout can carry many themes.

## The component

A full skin's `index.tsx` default-exports one component. The app renders it
twice: once for the front of the card (`view="summary"`) and once for the back
(`view="details"`, with `agentId` set). The app does the 3D flip between them.

```tsx
import type { SkinProps } from '@token-booth/skin-api';
import { formatTokens } from '@token-booth/skin-api';
import './style.css';

export default function MySkin({ snapshot, mode, view, agentId, preferences, actions }: SkinProps) {
  if (view === 'details') {
    const agent = snapshot?.agents.find((a) => a.id === agentId);
    return (
      <div className="my-skin-card">
        <button type="button" onClick={actions.back}>All agents</button>
        …
      </div>
    );
  }
  return (
    <div className="my-skin-card">
      {snapshot?.agents.map((a) => (
        <button key={a.id} type="button" onClick={() => actions.openDetails(a.id)}>{a.name}</button>
      ))}
    </div>
  );
}
```

```ts
interface SkinProps {
  snapshot: UsageSnapshot | null; // null until the first scan finishes (about a second)
  mode: 'expanded' | 'compact';
  view: 'summary' | 'details';
  agentId?: string; // set when view is 'details'
  preferences: { showResetTimes: boolean }; // the user's settings; respect them
  actions: {
    openDetails(agentId: string): void; // flip to an agent's details
    back(): void; // flip back to the summary
  };
}
```

The details face must always offer a way back: call `actions.back()` from a
visible button. If `agentId` doesn't match an agent (it went away), fall back to
the summary.

## The data you get

Your component cannot fetch data or talk to the app; everything it needs arrives
in `snapshot`. The full types, with comments, are in
[`src/shared/skin-api.ts`](src/shared/skin-api.ts).

```ts
interface UsageSnapshot {
  generatedAt: string; // ISO time; refreshed every 10 seconds
  agents: AgentUsage[]; // only agents whose local logs recorded tokens in the last 7 days
  totals: {
    today: TokenCounts;
    last7Days: TokenCounts;
    daily: { date: string; total: number }[]; // 7 local days, oldest first, today last
    hourly: number[]; // 24 hours, oldest first, this hour last
  };
}

interface AgentUsage {
  id: string; // 'claude-code' | 'codex' | more later
  name: string; // display name, e.g. 'Claude Code'
  status: AgentStatus; // always 'connected' today: agents without local token data are left out
  activity: 'active' | 'idle'; // active = wrote to a session in the last 2 minutes
  model?: string; // latest model id; formatModel() shortens Claude ids
  plan?: string; // plan name, when the agent records it (Codex does; Claude Code does not)
  today: TokenCounts;
  last7Days: TokenCounts;
  sessionsToday: number;
  toolCallsToday: number;
  daily: { date: string; total: number }[];
  hourly: number[];
  modelsToday: { model: string; total: number }[]; // largest first
  limits: LimitWindow[];
  cacheTracked?: boolean; // false: the agent records no cache use (Copilot)
  counters?: UsageCounter[]; // totals with no allowance, e.g. Copilot credits this month
}

interface UsageCounter {
  label: string; // 'Credits this month'
  value: number;
  resetsAtMs?: number; // when it starts again from zero
  scope?: string; // set when it covers only part of the usage: 'VS Code on this Mac'
}

interface LimitWindow {
  label: string; // '5-hour', 'Weekly · all models', 'Monthly'
  percentUsed: number; // 0–100
  resetsAtMs?: number; // when it refills, epoch ms
  resetsAt?: string; // the provider's own wording, when there's no exact time
}

interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
}
```

Helpers from `@token-booth/skin-api`: `formatTokens(33_900_000)` → `33.9M`,
`formatReset(limit)` → `resets in 1h 42m`, `formatModel('claude-opus-5-5')` →
`Opus 5.5`, `cacheHitRate(counts)` → a whole percentage, and
`formatCacheHit(agent)` → `96%`, or `—` for an agent that records no cache use,
and `formatCounter(counter)` → `0.1` or `1,250`. `formatReset()` takes a counter
too.

Your skin must handle every one of these states. The fixture in
`test/fixtures/snapshot.json` covers the common ones.

| State                                 | What to show                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `snapshot === null`                   | A loading state, such as "Scanning for agents…". Never a blank card.             |
| `agents.length === 0`                 | Say no usage was found and how to fix it ("Use Claude Code or Codex once…").     |
| `limits.length === 0`                 | Leave limit UI out, or show "—". Never show 0%: no data is not zero usage.        |
| `cacheTracked === false`              | Show cache hit as "—" (use `formatCacheHit()`), and don't label input as uncached. |
| `counters` with no `limits`           | Show the counter where the limit would go, as a number. Never as a bar or a percentage: there's no allowance to compare with. |
| `preferences.showResetTimes === false`| Hide every reset time.                                                           |
| Large numbers                         | Use `formatTokens()`. A single day can pass a billion tokens.                    |
| A new agent `id` you don't know       | Fall back to a theme colour. New adapters ship without skin updates.             |

`total` includes cache reads, which are most of the tokens for agentic tools and
much cheaper than fresh input. If your skin shows a breakdown, show `cacheRead`
on its own rather than folding it into input.

**There is no cost data.** No agent records what a request cost, and a
subscription isn't billed per token. Don't show dollar figures.

## Sizes and what the app draws

The app sets the card size; a skin cannot resize it. Your root element gets
`height: 100%` of the card.

| Mode       | Summary (front)                 | Details (back) |
| ---------- | ------------------------------- | -------------- |
| `expanded` | 640 × 420                       | 640 × 420      |
| `compact`  | 400 wide, as tall as your content | 400 × 296      |

In the compact summary the card hugs your content, and the window shrinks to
match, so it grows and shrinks with the number of agents. Lay that face out at
its natural height: don't use `flex: 1` or `margin-top: auto` to push things to
the bottom, because there is no spare height to fill.

The app draws, outside your card:

- **The control bar** under the card, on hover: Compact / Expanded and
  settings. Your card needs no controls for these. Hiding the widget is in the
  menu bar item.
- **The settings page**, which slides over your card, in your theme's colours.
- **The flip** between your two faces. Respect it: don't animate your own root
  element's transform.

Other things to know:

- The window is transparent around the card. Your corners and shadow are visible
  against whatever is behind the widget.
- Content must fit without scrolling. A scrolling list inside the card is fine.
- Dragging anywhere on the widget moves it, except on buttons, links and inputs.
  For any other element that reacts to clicks, add the class `no-drag`. Don't
  use `-webkit-app-region`: on macOS it stops clicks and hover from reaching
  your skin.

## Design guidelines

Token Booth sits on top of someone's work all day. It should read at a glance
and otherwise stay out of the way. Reviewers judge skins on these points:

1. **The agent row is the way in.** Make each agent on the front a button that
   calls `actions.openDetails(agent.id)`, with a hover state and a cue such as a
   chevron, so people find the details without being told.
2. **One headline per face.** The front answers "how much have I used, and how
   close am I to a limit". The back answers the same for one agent, then the
   detail.
3. **A readable surface.** The widget floats over arbitrary windows. Use a
   surface at least 80% opaque, so text stays readable over a white page or a
   busy screen.
4. **Contrast.** CI checks your theme. Check any colour your CSS adds on top,
   too: body text 4.5:1, large numbers and graphics 3:1.
5. **Colour has a meaning.** Give each agent its theme colour. Never rely on
   colour alone: pair it with a number or a label.
6. **Numbers in monospace**, so they don't jitter as they tick up. Use system
   fonts, or a font bundled as `.woff2` in your folder.
7. **Quiet motion.** Use motion only to show something is live (a pulse on an
   active agent) or for transitions under 1 second. Nothing flashes more than
   three times a second. Wrap animation in `@media (prefers-reduced-motion: reduce)`.
8. **Honest data.** Show what the snapshot says. Don't invent estimates, costs
   or trends, and don't hide an agent that is in `agents`.
9. **Accessible names.** Give graphics a `role="img"` and an `aria-label` that
   says the number (`"Claude Code 64% of 5-hour limit"`). Give icon-only buttons
   an `aria-label`. Mark purely decorative elements `aria-hidden`.
10. **Targets.** Buttons are at least 32 px tall.

## Rules CI enforces

`npm run validate:skins` runs on every PR. Each rule says why it exists.

- **Imports:** only `react`, `@token-booth/skin-api` and files in your own folder.
  Skins ship inside the app, so they cannot pull in dependencies.
- **No network, storage, `eval`, `new Function` or `dangerouslySetInnerHTML`.**
  The widget sees how people use their tools, and none of that may leave the
  machine. The page's Content Security Policy also blocks network requests.
- **No `window.tokenBooth`.** That bridge belongs to the app. Skins get data
  through props only.
- **CSS scoped to your id.** Every selector starts with `.<id>-`, and every
  `@keyframes` name with `<id>-`. Without this, one skin could restyle the app or
  another skin.
- **No `@import` and no remote `url()`.** Bundle the asset in your folder instead.
- **Folder of 200 KB or less**, containing only `.tsx`, `.ts`, `.css`, `.json`,
  `.svg`, `.png`, `.woff2` and `.md` files.
- **A valid theme.** Every colour is `#rrggbb`. `text` and `muted` need 4.5:1
  contrast against `surface`, and `accent` needs 3:1. The validator prints the
  ratio it measured.
- **Theme-only skins hold only `manifest.json`** (and an optional `README.md`),
  and `layout` must name a skin that has its own `index.tsx`.
- **TypeScript must compile** (`npm run typecheck`).

If the app hits an error while rendering a skin, the widget shows a "skin crashed"
card, and the user can switch skins in settings or from the menu bar.

## Opening the PR

- **One skin per PR**, changing only `skins/<your-id>/`. A PR that also edits
  files outside that folder fails CI. App changes go in their own PR.
- Run `npm run check`.
- Run `npm run screenshots` and attach your skin's six PNGs to the PR
  description: `screenshots/<id>-{expanded,compact}-{summary,details,settings}.png`.
  (The `screenshots/` folder is not committed.)
- Fill in the skin checklist in the PR template.

A maintainer reviews the code against these rules and the design guidelines
above, then merges.

### When the API changes

A field may be added to `UsageSnapshot` at any time. Removing or renaming one
raises `SKIN_API_VERSION`, and skins on the old version stop loading until
someone updates their `apiVersion` and code. The PR that makes the breaking
change updates the skins in this repo.
