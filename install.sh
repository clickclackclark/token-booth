#!/usr/bin/env bash
# Installs Token Booth from the latest GitHub release:
#
#   curl -fsSL https://raw.githubusercontent.com/samanthajeet/token-booth/main/install.sh | bash
#
# A file curl downloads isn't marked as coming from the internet, so macOS doesn't
# block the unsigned app on first launch the way it does a DMG downloaded in a
# browser.
#
# Options (after `bash -s --` when piped):
#   --no-open   install without opening the app
# Environment:
#   TOKEN_BOOTH_DIR   install here instead of /Applications

# Everything runs from main(), called on the last line, so a download that
# stops partway through runs nothing.
set -euo pipefail

APP="Token Booth.app"
DMG_URL="https://github.com/samanthajeet/token-booth/releases/latest/download/Token-Booth.dmg"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

main() {
  local open_app=1
  for arg in "$@"; do
    case "$arg" in
      --no-open) open_app=0 ;;
      *) fail "unknown option: $arg" ;;
    esac
  done

  [ "$(uname -s)" = "Darwin" ] || fail "Token Booth runs on macOS only."
  [ "$(uname -m)" = "arm64" ] || fail "Token Booth needs a Mac with Apple Silicon (M1 or later)."

  local dest="${TOKEN_BOOTH_DIR:-/Applications}"
  if [ ! -w "$dest" ]; then
    [ -z "${TOKEN_BOOTH_DIR:-}" ] || fail "can't write to $dest."
    dest="$HOME/Applications"
    mkdir -p "$dest"
    say "No permission to write to /Applications; installing to $dest instead."
  fi

  local tmp
  tmp="$(mktemp -d)"
  local mnt="$tmp/mnt"
  trap 'hdiutil detach -quiet "'"$mnt"'" 2>/dev/null || true; rm -rf "'"$tmp"'"' EXIT

  say "Downloading Token Booth…"
  curl -fL --progress-bar -o "$tmp/Token-Booth.dmg" "$DMG_URL"

  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$mnt" "$tmp/Token-Booth.dmg"
  [ -d "$mnt/$APP" ] || fail "the download doesn't contain $APP."
  codesign --verify --deep --strict "$mnt/$APP" || fail "the app's signature doesn't verify; not installing it."

  local binary="$dest/$APP/Contents/MacOS/Token Booth"
  if pgrep -fq "^$binary"; then
    say "Quitting the running Token Booth…"
    pkill -f "^$binary" || true
    sleep 1
  fi

  say "Installing to ${dest}…"
  rm -rf "${dest:?}/$APP"
  ditto "$mnt/$APP" "$dest/$APP"
  xattr -dr com.apple.quarantine "$dest/$APP" 2>/dev/null || true

  if [ "$open_app" = 1 ]; then
    open "$dest/$APP"
    say "Token Booth is open: look for ◉ in the menu bar."
  else
    say "Installed $dest/$APP."
  fi
}

main "$@"
