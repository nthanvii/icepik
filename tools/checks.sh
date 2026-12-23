# The checks of one look, run by run-look.sh (which has built it). WHAT:
#   quick   the seven screens on a phone, a few minutes
#   full    the whole part 1 list, about 20 minutes
#   After the app has stopped, full runs alerts-flows.mjs, which starts its own.
WHAT="${1:-quick}"
SEVEN=home,reports-nearby,alert,report-form,settings,settings-general,login,setup-theme

# The files no look may change, and POLICY_VERSION (against the commit
# look/base started from).
unchanged() {
  local from="${MAIN_COMMIT:-b2420fdfce0a0aba8d2b011165f9de51a0617584}" files
  files=$(git diff --name-only "$from" -- package.json package-lock.json proxy.ts public/sw.js scripts/layout-baseline.json)
  [ -z "$files" ] || { echo "changed: $files"; return 1; }
  [ "$(git show "$from:app/_components/policy.tsx" | grep 'POLICY_VERSION =')" = "$(grep 'POLICY_VERSION =' app/_components/policy.tsx)" ] || { echo "POLICY_VERSION changed"; return 1; }
  echo "package.json, package-lock.json, proxy.ts, public/sw.js, scripts/layout-baseline.json and POLICY_VERSION: no change"
}
# fit.mjs --lang en-XA: only sideways scrolling counts in part 1.
sideways() {
  node scripts/i18n/fit.mjs --lang en-XA --sizes 390x844 >/dev/null 2>&1
  node -e 'const r=JSON.parse(require("fs").readFileSync("i18n-out/fit.en-XA.json","utf8"));const p=r.problems.filter(x=>x.size==="390x844");const s=p.filter(x=>/sideways/.test(x.kind));console.log(`en-XA at 390x844: ${p.length} problems, ${s.length} of them sideways scrolling, ${(r.notReached??[]).length} screens not reached`);s.slice(0,8).forEach(x=>console.log(x.state,x.selector??x.key));process.exit(s.length||(r.notReached??[]).length?1:0)'
}
check unchanged unchanged
check lint npm run -s lint
check i18n npm run -s i18n:check
check glass node scripts/glass-contrast.mjs
start
if [ "$WHAT" = quick ]; then
  check a11y node scripts/a11y-audit.mjs --sizes 390x844 --states "$SEVEN" --skip-glass
  check fit-en node scripts/i18n/fit.mjs --lang en --sizes 390x844,360x667 --states "$SEVEN"
else
  check a11y node scripts/a11y-audit.mjs --sizes 390x844 --skip-glass
  check fit-en node scripts/i18n/fit.mjs --lang en --sizes 390x844,360x667 --states "$SEVEN"
  check leftovers node scripts/i18n/leftovers.mjs --all
  check fit-xa sideways
  check setup node scripts/setup-flows.mjs
  check recovery node scripts/recovery-flows.mjs
  check photo node scripts/photo-flows.mjs
fi
stop
[ "$WHAT" = quick ] || { sleep 2; check alerts node scripts/alerts-flows.mjs; }
