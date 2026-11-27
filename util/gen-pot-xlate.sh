#!/bin/bash
# I18N - Extract the strings the module MASKS via MoreI18N::xlate*.
#
# Companion to gen-pot.sh. gen-pot.sh extracts the markers the module OWNS
# (translate / plural / translateContext). The xlate* wrappers are deliberately
# invisible to that run (different name -> not an extraction keyword) because
# their strings are expected to be translated by the webtrees core POT.
#
# This script does the mirror extraction, so util/i18n-core-diff.mjs (mode 3)
# can check whether every masked string is still present in the core POT. A
# string used via MoreI18N::xlate() that the core no longer carries would
# render untranslated at runtime.
#
# Same deterministic output as gen-pot.sh (sorted msgid over a byte-sorted
# file list). Usage: gen-pot-xlate.sh <output-file>
set -euo pipefail

SCRIPTDIR=$(dirname "$(realpath -s "${BASH_SOURCE:-$0}")")
PROJECT_ROOT=$(realpath "${SCRIPTDIR}/..")

OUT="${1:?usage: gen-pot-xlate.sh <output-file>}"

if ! command -v xgettext >/dev/null 2>&1; then
    echo "gen-pot-xlate: xgettext not found (install gettext)" >&2
    exit 1
fi

mkdir -p "$(dirname "$OUT")"
cd "$PROJECT_ROOT" || exit 1

xgettext -L PHP \
  -s \
  --keyword=xlate \
  --keyword=xlateContext:1c,2 \
  --keyword=xlatePlural:1,2 \
  --add-comments=I18N \
  --from-code=utf-8 \
  --output="$OUT" \
  $(find . -not -path "./util/*" -not -path "./vendor/*" -not -path "./node_modules/*" -not -path "./tests/*" \( -name "*.php" -o -name "*.phtml" \) | LC_ALL=C sort)
