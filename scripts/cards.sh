#!/usr/bin/env bash
# Regenerates the README cards and the social preview with cardshot
# (https://github.com/whosdrix/cardshot). Start it first:
#
#   docker run -p 3000:3000 ghcr.io/whosdrix/cardshot
#   scripts/cards.sh
#
# The numbers come from the linkpad example in examples/linkpad.
set -euo pipefail

CARDSHOT="${CARDSHOT_URL:-http://localhost:3000}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/.github/assets"
mkdir -p "$OUT"

card() {
  local file="$1"
  shift
  local args=()
  for pair in "$@"; do args+=(--data-urlencode "$pair"); done
  curl -fsS -G "$CARDSHOT/og" "${args[@]}" -o "$OUT/$file"
  echo "$file"
}

# The mark: a page with a play button on it.
LOGO_SVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><rect width="44" height="44" rx="10" fill="#93a9ff"/><rect x="11" y="11" width="22" height="3" rx="1.5" fill="#0f1115" opacity=".45"/><rect x="11" y="17" width="14" height="3" rx="1.5" fill="#0f1115" opacity=".45"/><path d="M19 24.5v9.5l8-4.75z" fill="#0f1115"/></svg>'
LOGO="data:image/svg+xml;base64,$(printf '%s' "$LOGO_SVG" | base64 | tr -d '\n')"

feature() {
  card "$1.png" template=basic site=showwork "logo=$LOGO" accent=93a9ff "title=$2" "subtitle=$3"
}

feature one-file "One file. No server." \
  "The whole session in a single HTML page. It works offline and loads nothing."

feature secrets "Secrets out before you share." \
  "Keys, passwords, emails and your home folder are removed, then the page is checked again."

feature replay "Replay it, or just read it." \
  "Play the session back at 1x to 8x, or scroll it like an article. Every step has a link."

feature gif "A GIF for your README." \
  "Add -o demo.gif and the replay is recorded. Use .mp4 for video."

card social-preview.png template=basic w=1280 h=640 "logo=$LOGO" accent=93a9ff \
  title=showwork \
  "subtitle=Share a Claude Code session without sharing your secrets." \
  site=github.com/whosdrix/showwork
