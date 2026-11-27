#!/bin/bash
set -e
echo "-= Create release archive =-"
SCRIPTDIR=$(dirname "$(realpath -s "${BASH_SOURCE:-$0}")")
SRCDIR=$(realpath -m "$SCRIPTDIR/..")
DSTDIR=$(realpath -m "$SCRIPTDIR/../dist/linkenhancer")
VER=$(cat "$SRCDIR/latest-version.txt")

[[ ! -d "$DSTDIR" ]] && mkdir -p "$DSTDIR"

exclude_file=$(mktemp)
cat << EOT > "$exclude_file"
.vscode
node_modules
dist
.git*
gulpfile.mjs
package*.json
util/wt-patch/src/*/a
util/wt-patch/src/*/replacements.sed
util/wt-patch/patch.log
util/create-archive.sh
util/update-po-files.sh
util/gen-pot.sh
util/check-pot.sh
util/convert-po2mo.sh
util/pre-commit.sh
util/generate-class-hierarchy.php
util/export-le-i18n.php
util/generate-link-params.mjs
util/generate-cron-jobs-doc.php
util/extract-po-json.mjs
util/gen-pot-xlate.sh
util/i18n-core-diff.mjs
util/sync-docs-local.sh
util/i18n-*.json
util/le-i18n-*.json
resources/*/index-*.*
resources/js/src
resources/js/tests
resources/img
resources/css/icons
resources/views/*.phtml.~*
resources/lang/*.po*
resources/lang/*.mo
util/wthb-toc
.weblate
requirements.txt
.venv
.env
tests
.npmrc
vendor/phpstan
phpstan-bootstrap.php
phpstan*
.forgejo
EOT

cd "$SRCDIR" || exit 1
rsync -a --delete --exclude-from="$exclude_file" . "$DSTDIR"
rm "$exclude_file"

cd "$DSTDIR/.." || exit 1
zipfile="linkenhancer_v${VER}.zip"
[[ -f "$zipfile" ]] && rm "$zipfile"
zip -rq "$zipfile" linkenhancer
rm -rf "$DSTDIR"
echo "archive: $(realpath -m "$DSTDIR/..")/$zipfile"
