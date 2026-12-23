#!/usr/bin/env bash
# After all-checks.sh: what changed since, the screens that failed, whole alerts runs, and the layout comparison.
#   second-checks.sh <result file> <prototype> <main>
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT=$1; R=$2; M=$3; : > "$OUT"
ST=card-photos,photo-viewer,report-photos,report-photo-viewer,report-photo-cover,rights-details,report-nearby
{
echo "$R photo-2 -- node scripts/photo-flows.mjs"
echo "$R alerts-all --no-app -- node scripts/alerts-flows.mjs"
echo "$M alerts-all --no-app -- node scripts/alerts-flows.mjs"
echo "$R fit-en-2 -- node scripts/i18n/fit.mjs --lang en --states $ST"
echo "$R a11y-2a -- node scripts/a11y-audit.mjs --skip-glass --states $ST --sizes 390x844,1280x800,320x568"
echo "$R a11y-2b -- node scripts/a11y-audit.mjs --skip-glass --states $ST --sizes 360x667,768x1024,844x390"
for w in $R $M; do
echo "$w again-1 -- node scripts/a11y-audit.mjs --skip-glass --states search-results,profile-emoji,forgot-demo,alerts-refused --sizes 768x1024,1024x768,820x1180,360x667"
echo "$w again-2 -- node scripts/a11y-audit.mjs --skip-glass --states alert,card-photos,reports-selected,report-nearby --sizes 320x568,320x200"
for s in 390x844 1280x800 360x667 768x1024 1024x768 820x1180 844x390; do echo "$w layout-$s -- node scripts/capture-layout.mjs --compare --sizes $s --shots $w/i18n-out/run/shots-$s"; done; done
} | xargs -P3 -I{} bash -c 'set -- $1; "$0/iso.sh" "$@" | sed "s|^|$1 |" >> "'"$OUT"'"' "$HERE" {}
echo ALL DONE >> "$OUT"
