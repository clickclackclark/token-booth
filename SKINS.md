# Building a skin

A skin is the whole look of Token Booth: one React component that receives the
usage data and draws it. You don't need to touch the app. Your PR adds one folder
under `skins/`, and CI checks it against the rules on this page.

- [Quick start](#quick-start)
- [What's in a skin folder](#whats-in-a-skin-folder)
- [The data you get](#the-data-you-get)
- [The two sizes](#the-two-sizes)
- [Design guidelines](#design-guidelines)
- [Rules CI enforces](#rules-ci-enforces)
- [Opening the PR](#opening-the-pr)

## Quick start

```bash
git clone https://github.com/samanthajeet/token-booth && cd token-booth
npm install
cp -R skins/nebula skins/my-skin          # your skin's id: kebab-case
```

1. In `skins/my-skin/manifest.json`, set `id` to `my-skin` and fill in `name`,
   `author` (your GitHub handle) and `description`.
2. Rename every CSS class from `nebula-` to `my-skin-`, in both `index.tsx` and
   `style.css`.
3. Run `npm run dev`, click **◉** in the menu bar, then **Skin → your skin**. Saving
   a file reloads the widget.
4. Run `npm run check` until it passes, then `npm run screenshots`.

## What's in a skin folder

```
skins/my-skin/
  manifest.json   required
  index.tsx       required: default-exports the skin component
  style.css       optional: any other .tsx/.ts/.css files are fine too
  assets…         optional: .svg, .png, .woff2. The whole folder must be 200 KB or less
```

**manifest.json**

| Field         | Rule                                                        |
| ------------- | ----------------------------------------------------------- |
| `id`          | Same as the folder name. Kebab-case, 2–32 characters.       |
| `name`        | Shown in the Skin menu. 24 characters or fewer.             |
| `author`      | Your GitHub handle.                                         |
| `description` | One sentence, 140 characters or fewer.                      |
| `version`     | `1.0.0` to start. Bump it when you change the skin.         |
| `apiVersion`  | The current `SKIN_API_VERSION` in `src/shared/skin-api.ts`. |

**index.tsx**

```tsx
import type { SkinProps } from '@token-booth/skin-api';
import { formatTokens } from '@token-booth/skin-api';
import './style.css';

export default function MySkin({ snapshot, mode }: SkinProps) {
  if (mode === 'compact') return <div className="my-skin-pill">…</div>;
  return <div className="my-skin-card">…</div>;
}
```

## The data you get

Your component gets two props and nothing else. It cannot fetch data or talk to
the app; everything it needs arrives here. The full types, with comments, are in
[`src/shared/skin-api.ts`](src/shared/skin-api.ts).

```ts
interface SkinProps {
  snapshot: UsageSnapshot | null; // null until the first scan finishes (about a second)
  mode: 'expanded' | 'compact';
}

interface UsageSnapshot {
  generatedAt: string; // ISO time; refreshed every 10 seconds
  agents: AgentUsage[]; // installed agents only
  totals: { today: TokenCounts; last7Days: TokenCounts };
}

interface AgentUsage {
  id: string; // 'claude-code' | 'codex' | 'cursor' | more later
  name: string; // display name, e.g. 'Claude Code'
  status: 'connected' | 'no-data' | 'not-installed' | 'error';
  activity: 'active' | 'idle'; // active = wrote to a session in the last 2 minutes
  model?: string;
  today: TokenCounts;
  last7Days: TokenCounts;
  sessionsToday: number;
  limits: LimitWindow[]; // plan limits, e.g. { label: 'Session · 5h', percentUsed: 64, resetsAt: 'Dec 15 at 4:50pm' }
  note?: string; // short reason, for no-data and error
}

interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
}
```

Your skin must handle every one of these states. The fixture in
`test/fixtures/snapshot.json` covers the common ones.

| State                                 | What to show                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `snapshot === null`                   | A loading state, such as "Scanning for agents…". Never a blank card.             |
| `agents.length === 0`                 | Say no agents were found and how to fix it ("Install Claude Code or Codex…").    |
| `status: 'no-data'` or `'error'`      | The agent's name with its `note`, without token numbers.                         |
| `limits.length === 0`                 | Leave limit UI out, or show "—". Never show 0%: no data is not zero usage.        |
| Large numbers                         | Use `formatTokens()` (`33.9M`). A single day can pass a billion tokens.          |
| A new agent `id` you don't know       | Fall back to a default accent. New adapters ship without skin updates.           |

`total` includes cache reads, which are most of the tokens for agentic tools and
much cheaper than fresh input. If your skin shows a breakdown, show `cacheRead`
on its own rather than folding it into input.

## The two sizes

The app sets the window size; a skin cannot resize it.

| Mode       | Window     | Keep clear                                                     |
| ---------- | ---------- | -------------------------------------------------------------- |
| `expanded` | 340 × 440  | The top-right 64 × 36 px, where the collapse and hide buttons appear on hover. |
| `compact`  | 280 × 64   | The right-most 64 px, for the same buttons.                    |

- The window is transparent. Inset your surface by about 8 px so its rounded
  corners and glow aren't clipped.
- Content must fit without scrolling the window. A scrolling list inside the card
  is fine.
- The whole widget is a drag handle. Buttons, links and inputs opt out
  automatically. For any other element that reacts to clicks, add the class
  `no-drag`.

## Design guidelines

Token Booth sits on top of someone's work all day. It should read at a glance
and otherwise stay out of the way. Reviewers judge skins on these points:

1. **One headline.** A glance should answer one question: how much have I used,
   or how close am I to a limit. Put the rest below it.
2. **Dark and translucent by default.** The widget floats over arbitrary windows.
   Use a solid or blurred surface at least 80% opaque, so text stays readable over
   a white page or a busy screen.
3. **Contrast.** Body text needs at least 4.5:1 against your surface, and large
   numbers at least 3:1. Check your darkest and lightest text.
4. **Colour has a meaning.** Give each agent one accent, and use warning colours
   only for limits: calm below 60%, amber from 60%, red from 85%. Never rely on
   colour alone: pair it with a number or a label.
5. **Numbers in monospace**, so they don't jitter as they tick up. Use system
   fonts, or a font bundled as `.woff2` in your folder.
6. **Quiet motion.** Use motion only to show something is live (a pulse on an
   active agent) or for transitions under 600 ms. Nothing flashes more than three
   times a second. Wrap animation in `@media (prefers-reduced-motion: reduce)`.
7. **Honest data.** Show what the snapshot says. Don't invent estimates or fake
   trends, and don't hide an agent that is in `agents`.
8. **Accessible names.** Give graphics a `role="img"` and an `aria-label` that
   says the number (`"Session: 64% used"`). Mark purely decorative elements
   `aria-hidden`.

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
- **TypeScript must compile** (`npm run typecheck`).

If the app hits an error while rendering a skin, the widget shows a "skin crashed"
card, and the user can switch skins from the menu bar.

## Opening the PR

- **One skin per PR**, changing only `skins/<your-id>/`. A PR that also edits
  files outside that folder fails CI. App changes go in their own PR.
- Run `npm run check`.
- Run `npm run screenshots` and attach `screenshots/<id>-expanded.png` and
  `screenshots/<id>-compact.png` to the PR description. (The `screenshots/`
  folder is not committed.)
- Fill in the skin checklist in the PR template.

A maintainer reviews the code against these rules and the design guidelines
above, then merges.

### When the API changes

A field may be added to `UsageSnapshot` at any time. Removing or renaming one
raises `SKIN_API_VERSION`, and skins on the old version stop loading until
someone updates their `apiVersion` and code. The PR that makes the breaking
change updates the skins in this repo.
