#!/bin/bash
# I18N - Generate a .pot file from the module source.
#
# Single source of truth for the xgettext parameters: BOTH update-po-files.sh
# (manual regeneration) and check-pot.sh (the pre-commit drift guard) call
# this, so the generation parameters can never drift apart.
#
# Deterministic output: entries sorted by msgid (-s) over a byte-sorted file
# list (LC_ALL=C sort). A plain unsorted `find` emits filesystem (inode)
# order, which drifts across machines and over time -> POT churn.
#
# Usage: gen-pot.sh <output-file>
set -euo pipefail

SCRIPTDIR=$(dirname "$(realpath -s "${BASH_SOURCE:-$0}")")
PROJECT_ROOT=$(realpath "${SCRIPTDIR}/..")

OUT="${1:?usage: gen-pot.sh <output-file>}"

if ! command -v xgettext >/dev/null 2>&1; then
    echo "gen-pot: xgettext not found (install gettext)" >&2
    exit 1
fi

mkdir -p "$(dirname "$OUT")"
cd "$PROJECT_ROOT" || exit 1

xgettext -L PHP \
  -s \
  --keyword=translate \
  --keyword=plural:1,2 \
  --keyword=translateContext:1c,2 \
  --add-comments=I18N \
  --from-code=utf-8 \
  --output="$OUT" \
  $(find . -not -path "./util/*" -not -path "./vendor/*" -not -path "./node_modules/*" -not -path "./tests/*" \( -name "*.php" -o -name "*.phtml" \) | LC_ALL=C sort)
