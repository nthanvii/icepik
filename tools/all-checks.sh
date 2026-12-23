#!/usr/bin/env bash
# All the repo's checks on one or more built worktrees, four at a time, each
# with its own app (iso.sh).  all-checks.sh <result file> <worktree>…
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT=$1; shift; : > "$OUT"
jobs_for() { local w=$1; cat <<J
$w leftovers -- node scripts/i18n/leftovers.mjs --all
$w fit-en -- node scripts/i18n/fit.mjs --lang en
$w fit-xa -- node scripts/i18n/fit.mjs --lang en-XA
$w photo -- node scripts/photo-flows.mjs
$w recovery -- node scripts/recovery-flows.mjs
$w setup-a -- node scripts/setup-flows.mjs --only first,theme,account,location,preview
$w setup-b -- node scripts/setup-flows.mjs --only motion,outside,places,alerts,finish,settings,demo,phone
$w alerts-a --no-app -- node scripts/alerts-flows.mjs --only headers,fresh,enable,push
$w alerts-b --no-app -- node scripts/alerts-flows.mjs --only tap,sync,stop
$w alerts-c --no-app -- node scripts/alerts-flows.mjs --only teardown,realtime,screen
J
for s in 390x844 1280x800 360x667 768x1024 1024x768 820x1180 844x390 320x568,320x200; do echo "$w a11y-${s%%,*} -- node scripts/a11y-audit.mjs --skip-glass --sizes $s"; done; }
for w in "$@"; do (cd "$w"; npm run -s lint > i18n-out/run/lint.log 2>&1; echo "$? $w lint"; npm run -s i18n:check > i18n-out/run/i18n.log 2>&1; echo "$? $w i18n:check"; node scripts/glass-contrast.mjs > i18n-out/run/glass.log 2>&1; echo "$? $w glass-contrast") >> "$OUT"; done
for w in "$@"; do jobs_for "$w"; done | xargs -P4 -I{} bash -c 'set -- $1; "$0/iso.sh" "$@" | sed "s|^|$1 |" >> "'"$OUT"'"' "$HERE" {}
echo ALL DONE >> "$OUT"
