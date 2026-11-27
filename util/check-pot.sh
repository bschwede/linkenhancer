#!/bin/bash
# I18N - Guard: fail if the i18n POT is out of date with the source.
#
# Regenerates the POT with the SAME parameters as util/gen-pot.sh (into a temp
# file) and compares it against the staged (index) POT, ignoring the
# POT-Creation-Date timestamp (which changes on every generation). Using the
# index means a not-yet-staged regeneration is caught ("git add the POT").
#
# Exit 0 = in sync (or skipped); 1 = out of date / not staged.
SCRIPTDIR=$(dirname "$(realpath -s "${BASH_SOURCE:-$0}")")
PROJECT_ROOT=$(realpath "${SCRIPTDIR}/..")
cd "$PROJECT_ROOT" || exit 1
POT_REL="resources/lang/messages.pot"

# no xgettext -> cannot check; skip (do not fail). Mirrors analyse:php's skip.
if ! command -v xgettext >/dev/null 2>&1; then
    echo "check-pot: skip (xgettext not available)"
    exit 0
fi

TMP="$(mktemp "${TMPDIR:-/tmp}/le-pot-XXXXXX")"
REF="$(mktemp "${TMPDIR:-/tmp}/le-potref-XXXXXX")"
trap 'rm -f "$TMP" "$REF"' EXIT

# reference = the staged (index) POT; fall back to the working-tree file.
if git cat-file -e ":$POT_REL" 2>/dev/null; then
    git show ":$POT_REL" > "$REF"
elif [ -f "$POT_REL" ]; then
    cp "$POT_REL" "$REF"
else
    echo "check-pot: skip (no $POT_REL)"
    exit 0
fi

if ! "$SCRIPTDIR/gen-pot.sh" "$TMP"; then
    echo "check-pot: POT regeneration failed" >&2
    exit 1
fi

# the run-timestamp changes on every generation - drop the line before diffing
norm() { grep -v '^"POT-Creation-Date:' "$1"; }

if diff <(norm "$REF") <(norm "$TMP") >/dev/null; then
    exit 0
fi

echo "check-pot: $POT_REL is out of date with the source (or not staged)." >&2
echo "           Run: npm run updatepo   then: git add $POT_REL" >&2
exit 1
