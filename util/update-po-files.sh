#!/bin/bash
# I18N - Update PO-/POT-files from source code (linkenhancer module)
#
# Translatable literals in cron-jobs.php are wrapped in
# MoreI18N::translate() (identity marker - the last qualified name component
# "translate" matches --keyword=translate, so xgettext extracts them without
# translating at manifest load time).
#
# Strings already covered by the webtrees core POT are NOT extracted: the code
# wraps them in MoreI18N::xlate() (same runtime behaviour, different name ->
# invisible to xgettext). After a core update, run `npm run i18n:core-diff`
# (util/i18n-core-diff.mjs) to compare resources/lang/messages.pot against the
# core POT and to check that every MoreI18N::xlate() string is still carried by
# core (mode 3); mask any newly covered msgids with MoreI18N::xlate() in the code.
#
# The xgettext parameters live in util/gen-pot.sh (single source of truth,
# shared with the pre-commit drift guard util/check-pot.sh).
SCRIPTDIR=$(dirname "$(realpath -s "${BASH_SOURCE:-$0}")")
PROJECT_ROOT=$(realpath "${SCRIPTDIR}/..")
LANG_DIR="$PROJECT_ROOT/resources/lang"
POT_FILE="$LANG_DIR/messages.pot"

cd "$PROJECT_ROOT" || exit 1

echo "📦 Generate POT-File: $POT_FILE"
"$SCRIPTDIR/gen-pot.sh" "$POT_FILE"

echo "✅ POT-file created."

exit 0
## po files are updated via Weblate to prevent conflicts
# init PO-files
for PO_FILE in "$LANG_DIR"/*.po; do
  lang=$(basename "${PO_FILE%.*}")

  if [[ -f "$PO_FILE" ]]; then
    echo "🔄 Update existing PO-file for [$lang]"
    msgmerge --update --previous --backup=none "$PO_FILE" "$POT_FILE"
  else
    echo "🆕 Create new PO-file for [$lang]"
    msginit --input="$POT_FILE" --locale="$lang" --output-file="$PO_FILE" --no-translator
  fi
done

echo "✅ All language files are up to date."
exit 0
