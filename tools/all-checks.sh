#!/usr/bin/env bash
# All the repo's checks on a built worktree, four at a time, the longest first, each with its own app (iso.sh). fit.mjs in English
# runs in a second built worktree of the same commit, so the two runs don't write the same report.  all-checks.sh <result file> <worktree> <second worktree>
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT=$1; w=$2; w2=$3; : > "$OUT"
(cd "$w"; npm run -s lint > i18n-out/run/lint.log 2>&1; echo "$? $w lint"; npm run -s i18n:check > i18n-out/run/i18n.log 2>&1; echo "$? $w i18n:check"; node scripts/glass-contrast.mjs > i18n-out/run/glass.log 2>&1; echo "$? $w glass-contrast") >> "$OUT"
{ echo "$w fit-xa -- node scripts/i18n/fit.mjs --lang en-XA"; echo "$w2 fit-en -- node scripts/i18n/fit.mjs --lang en"
for s in 1280x800 768x1024 360x667 390x844 844x390 1024x768 820x1180 320x568,320x200; do echo "$w a11y-${s%%,*} -- node scripts/a11y-audit.mjs --skip-glass --sizes $s"; done
cat <<J
$w leftovers -- node scripts/i18n/leftovers.mjs --all
$w alerts --no-app -- node scripts/alerts-flows.mjs
$w photo -- node scripts/photo-flows.mjs
$w setup-a -- node scripts/setup-flows.mjs --only first,theme,account,location,preview
$w setup-b -- node scripts/setup-flows.mjs --only motion,outside,places,alerts,pages,finish,settings,demo,phone
$w recovery -- node scripts/recovery-flows.mjs
J
for s in 390x844 1280x800 360x667 768x1024 844x390; do echo "$w layout-$s -- node scripts/capture-layout.mjs --compare --sizes $s --shots $w/i18n-out/run/shots-$s"; done; } |
xargs -P4 -I{} bash -c 'set -- $1; "$0/iso.sh" "$@" | sed "s|^|$1 |" >> "'"$OUT"'"' "$HERE" {}
echo ALL DONE >> "$OUT"
