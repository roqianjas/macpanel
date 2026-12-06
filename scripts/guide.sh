#!/bin/bash
# User guide: the source is docs/guide/*.md (Indonesian) and docs/guide/en/*.md (English), in the repo. This script:
#   guide.sh install   -> copy to $MACPANEL_HOME/docs and docs/en (read by the panel's Documentation page, by UI language)
#   guide.sh usage     -> rebuild docs/USAGE.md and docs/USAGE.en.md (all chapters joined)
#   guide.sh check     -> fail when a USAGE file differs from its joined chapters, or when the English chapters
#                         are not one-to-one with the Indonesian ones (used by make check)
set -euo pipefail
cd "$(dirname "$0")/.."
MP="${MACPANEL_HOME:-$HOME/MacPanel}"
build() { # $1 = chapter dir, $2 = intro line
  printf '# Usage\n\n%s\n\n---\n' "$2"
  for f in "$1"/*.md; do printf '\n'; cat "$f"; done
}
ID_NOTE='Panel user guide, Indonesian (also shown inside the panel under Dokumentasi). English: USAGE.en.md.'
EN_NOTE='Panel user guide, English (also shown inside the panel under Documentation when the interface is English). Indonesian: USAGE.md.'
names() { (cd "$1" && ls *.md); }
case "${1:-}" in
  install)
    mkdir -p "$MP/docs/en"
    cp docs/guide/*.md "$MP/docs/"
    cp docs/guide/en/*.md "$MP/docs/en/"
    echo "guide: $(ls docs/guide/*.md | wc -l | tr -d ' ') chapters (id) + $(ls docs/guide/en/*.md | wc -l | tr -d ' ') (en) -> $MP/docs";;
  usage)
    build docs/guide "$ID_NOTE" > docs/USAGE.md
    build docs/guide/en "$EN_NOTE" > docs/USAGE.en.md
    echo "docs/USAGE.md and docs/USAGE.en.md rebuilt";;
  check)
    build docs/guide "$ID_NOTE" | cmp -s - docs/USAGE.md || { echo "docs/USAGE.md is stale: run 'make usage'"; exit 1; }
    build docs/guide/en "$EN_NOTE" | cmp -s - docs/USAGE.en.md || { echo "docs/USAGE.en.md is stale: run 'make usage'"; exit 1; }
    diff <(names docs/guide) <(names docs/guide/en) >/dev/null || { echo "English chapters are not one-to-one with the Indonesian ones:"; diff <(names docs/guide) <(names docs/guide/en) || true; exit 1; }
    echo "usage: in sync";;
  *) sed -n 2,7p "$0"; exit 2;;
esac
