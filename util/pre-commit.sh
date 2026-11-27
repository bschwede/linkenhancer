#!/bin/bash
# Pre-commit: i18n POT + PHPStan + PHP-Tests
#
# Install (recommended, keeps the module the source of truth):
#   npm run install-hooks
#     = ln -sf <top>/util/pre-commit.sh <top>/.git/hooks/pre-commit
# Manual fallback (a copy - resolved via the git repo root):
#   cp util/pre-commit.sh .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
#
# WT_ROOT (optional): point the Webtrees context (vendor/autoload.php) at a
# different install, e.g. when the module is bind-mounted somewhere without a
# sibling webtrees vendor/. Default: two levels above the module root.

# Weichenfunktion: resolve the module root regardless of how the hook is
# installed.
#   (a) symlink to util/pre-commit.sh  -> realpath lands inside the module
#       (…/util/pre-commit.sh), so the root is derivable from the script path
#       without git;
#   (b) a copy at .git/hooks/pre-commit (or any other unexpected location)
#       -> fall back to the git repo root (the module is its own repo).
module_root() {
    local real
    real="$(realpath "${BASH_SOURCE[0]}" 2>/dev/null || true)"
    if [[ -n "$real" && "$(basename "$real")" == "pre-commit.sh" \
          && "$(basename "$(dirname "$real")")" == "util" ]]; then
        dirname "$(dirname "$real")"
    else
        git rev-parse --show-toplevel
    fi
}

ROOT="$(module_root)"
if [[ -z "$ROOT" || ! -f "$ROOT/latest-version.txt" ]]; then
    echo "✗ module root not resolved (expected latest-version.txt at: ${ROOT:-<none>})"
    exit 1
fi
cd "$ROOT" || exit 1

# Webtrees context: default two levels up from the module, overridable.
WT="${WT_ROOT:-$(cd "$ROOT/../.." && pwd)}"
if [[ ! -f "$WT/vendor/autoload.php" ]]; then
    echo "✗ No Webtrees context found ($WT/vendor/autoload.php fehlt)."
    echo "  Commit must be run on the bind-mount path, e.g.:"
    echo "  cd /path/to/webtrees/modules_v4/linkenhancer && git commit -m \"...\""
    echo "  or: WT_ROOT=/path/to/webtrees git commit -m \"...\""
    exit 1
fi

echo "→ i18n POT up-to-date?"
util/check-pot.sh || exit 1

echo "→ PHPStan..."
vendor/bin/phpstan analyse -c phpstan.neon --error-format=table || exit 1

echo "→ PHP-Tests..."
for f in tests/test-*.php; do
    php "$f" || exit 1
done

echo "✓ Pre-commit checks passed."
