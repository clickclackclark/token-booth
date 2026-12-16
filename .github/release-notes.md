## What's new

- **Grok Build:** Token Booth now shows Grok Build (formerly Cursor): tokens, models and sessions from the `grok` CLI, and your plan's limit and reset. Install xAI's CLI with `curl -fsSL https://x.ai/cli/unified/install.sh | bash` and sign in once. Chats in the Grok Build app count toward the limit but record no tokens.

## Install

For Macs with Apple Silicon (M1 or later).

**In Terminal (quickest, no security prompts):**

```bash
curl -fsSL https://raw.githubusercontent.com/samanthajeet/token-booth/main/install.sh | bash
```

**Or from the DMG below:**

1. Download **Token-Booth.dmg**, open it, and drag **Token Booth** into **Applications**.
2. Open Token Booth. macOS shows *"Token Booth" Not Opened* with **Move to Trash** and **Done**. Click **Done**. The app isn't damaged; it just isn't signed with a paid Apple Developer ID.
3. Open **System Settings → Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to *"Token Booth" was blocked to protect your Mac*.
4. Click **Open Anyway** again in the dialog, and enter your password or use Touch ID.

You only do this once. If **Open Anyway** isn't there, open Token Booth again and go straight back to Privacy & Security.

To update, run the Terminal command again, or download the new DMG and replace the app. From v0.1.2, Token Booth tells you when an update is out.

Token Booth reads your agents' local logs and never sends your usage anywhere. Once a day it asks GitHub for the latest version; turn that off in Settings.
