#!/bin/bash
# I18N - Update the POT and (optionally) the PO files (linkenhancer module).
#
# POT: regenerated only when the source changed (content differs, ignoring the
#       POT-Creation-Date timestamp), so the committed POT is not churned by
#       timestamps. Pass -f/--force to rewrite it unconditionally.
#
# PO:  the .po files are managed by Weblate, so by default they are left
#       untouched. To update them locally, pass --po:
#         --po all        update every existing <lang>.po
#         --po de,fr,es   update the listed languages; any that have no .po yet
#                         are created with msginit
#       An existing .po is rewritten only when the merge would actually change
#       its entries: the merge is applied to a scratch copy and compared with
#       msgcat (which canonicalises the header) - the same "diff, write only on
#       change" idea as check-pot.sh.
#
# Translatable literals in cron-jobs.php are wrapped in MoreI18N::translate()
# (identity marker - the last qualified name component "translate" matches
# --keyword=translate, so xgettext extracts them without translating at manifest
# load time). Strings already covered by the webtrees core POT are NOT extracted:
# the code wraps them in MoreI18N::xlate() (different name -> invisible to
# xgettext). After a core update, run `npm run i18n:core-diff` (mode 3) to check
# that every MoreI18N::xlate() string is still carried by core; mask any newly
# covered msgids with MoreI18N::xlate() in the code.
#
# The xgettext parameters live in util/gen-pot.sh (single source of truth,
# shared with the pre-commit drift guard util/check-pot.sh).
set -euo pipefail

SCRIPTDIR=$(dirname "$(realpath -s "${BASH_SOURCE:-$0}")")
PROJECT_ROOT=$(realpath "${SCRIPTDIR}/..")
LANG_DIR="$PROJECT_ROOT/resources/lang"
POT_FILE="$LANG_DIR/messages.pot"

usage() {
    cat <<'EOF'
Usage: update-po-files.sh [-f|--force] [--po all|lang1,lang2,...]

  (no --po)    regenerate the POT only if the source changed; leave the .po
               files untouched (they are managed by Weblate)
  -f, --force  rewrite the POT even if it is unchanged
  --po all     msgmerge every existing <lang>.po
  --po de,fr   msgmerge the listed languages; create any missing ones (msginit)
EOF
}

# --- parse args ---
FORCE=0
PO_TARGET=""
while [ $# -gt 0 ]; do
    case "$1" in
        -f|--force) FORCE=1 ;;
        --po)   PO_TARGET="${2:?--po needs a value: all|lang1,lang2,...}"; shift ;;
        --po=*) PO_TARGET="${1#--po=}" ;;
        -h|--help) usage; exit 0 ;;
        *) echo "update-po-files: unknown argument: $1" >&2; usage >&2; exit 2 ;;
    esac
    shift
done

cd "$PROJECT_ROOT" || exit 1

if ! command -v xgettext >/dev/null 2>&1; then
    echo "update-po-files: xgettext not found (install gettext)" >&2
    exit 1
fi

# drop the run-timestamp before comparing (it changes on every generation)
norm() { grep -v '^"POT-Creation-Date:' "$1" || true; }

TMP="$(mktemp "${TMPDIR:-/tmp}/le-pot-XXXXXX")"
trap 'rm -f "$TMP"' EXIT

# --- 1) POT: only when required (content changed) or forced ---
"$SCRIPTDIR/gen-pot.sh" "$TMP"

changed=1
if [ -f "$POT_FILE" ] && diff <(norm "$POT_FILE") <(norm "$TMP") >/dev/null; then
    changed=0
fi
if [ ! -f "$POT_FILE" ]; then
    echo "📦 Create POT: $POT_FILE"
    cp "$TMP" "$POT_FILE"
elif [ "$FORCE" -eq 1 ]; then
    echo "📦 Force-update POT: $POT_FILE"
    cp "$TMP" "$POT_FILE"
elif [ "$changed" -eq 1 ]; then
    echo "📦 Update POT: $POT_FILE"
    cp "$TMP" "$POT_FILE"
else
    echo "ℹ️  POT up to date - leaving $POT_FILE as-is (use -f to force)"
fi

# --- 2) PO: opt-in only (Weblate-managed by default) ---
if [ -z "$PO_TARGET" ]; then
    echo "ℹ️  PO files untouched (Weblate-managed). Use --po all|lang1,lang2 to update."
    exit 0
fi

files=()
if [ "$PO_TARGET" = "all" ]; then
    shopt -s nullglob
    files=( "$LANG_DIR"/*.po )
    shopt -u nullglob
    if [ ${#files[@]} -eq 0 ]; then
        echo "update-po-files: no .po files in $LANG_DIR" >&2
        exit 1
    fi
else
    IFS=',' read -ra _langs <<< "$PO_TARGET"
    for lang in "${_langs[@]}"; do
        lang="${lang//[[:space:]]/}"
        [ -n "$lang" ] || continue
        files+=( "$LANG_DIR/$lang.po" )
    done
fi

for PO_FILE in "${files[@]}"; do
    lang=$(basename "${PO_FILE%.*}")

    if [ ! -f "$PO_FILE" ]; then
        echo "🆕 msginit  [$lang] (new file)"
        msginit --input="$POT_FILE" --locale="$lang" --output-file="$PO_FILE" --no-translator
        continue
    fi

    # Merge into a scratch copy; rewrite the real file only if the entries change
    # (msgcat canonicalises both sides, so the header re-serialisation that
    # msgmerge performs does not count as a change - like check-pot.sh dropping
    # the POT-Creation-Date before it diffs).
    SPO=$(mktemp "${TMPDIR:-/tmp}/le-po-XXXXXX")
    cp "$PO_FILE" "$SPO"
    if ! msgmerge --update --backup=none "$SPO" "$POT_FILE" 2>/dev/null; then
        rm -f "$SPO"
        echo "⚠️  [$lang] msgmerge failed - PO left unchanged" >&2
        continue
    fi
    if diff <(msgcat "$PO_FILE" 2>/dev/null) <(msgcat "$SPO" 2>/dev/null) >/dev/null; then
        rm -f "$SPO"
        echo "ℹ️  [$lang] up to date - PO untouched"
    else
        cp "$SPO" "$PO_FILE"
        rm -f "$SPO"
        echo "🔄 msgmerge [$lang] (updated)"
    fi
done

echo "✅ done."
