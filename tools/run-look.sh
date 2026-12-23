#!/usr/bin/env bash
# Builds a look, starts it against the two stand-in databases, runs commands
# or its checks, and stops everything again.
#
#   run-look.sh build <worktree>                     build only (skipped when nothing changed)
#   run-look.sh with <worktree> -- <command…>        build, start, run one command in the worktree, stop
#   run-look.sh alone <worktree> -- <command…>       run one command that starts its own app (alerts-flows.mjs)
#   run-look.sh checks <worktree> [quick|full]       build, start, run the repo's checks, stop
#
# The app and the databases use fixed ports (3000, 54321, 54322), so one look
# runs at a time: calls wait for each other on a lock, and it stops when some
# other program holds a port. Output of each check: <worktree>/i18n-out/run/.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:-}"; WT="$(cd "${2:-.}" && pwd)"; shift 2 || true
export NODE_PATH="${NODE_PATH_PLAYWRIGHT:-/opt/node22/lib/node_modules}"
LOCK=/tmp/icepik-look-ports.lock
OUT="$WT/i18n-out/run"; mkdir -p "$OUT"
cd "$WT" || exit 2

build() {
  # What the build depends on, so an unchanged look isn't built twice.
  local now; now=$( (git rev-parse HEAD:app HEAD:lib HEAD:messages 2>/dev/null; git status --porcelain -uall -- app lib messages public proxy.ts next.config.ts package.json; git ls-files -mo --exclude-standard -- app lib messages public proxy.ts next.config.ts | sort | xargs -r -d '\n' sha1sum 2>/dev/null) | sha1sum | cut -c1-40)
  if [ -f .next/BUILD_ID ] && [ "$(cat .next/look-source 2>/dev/null)" = "$now" ]; then echo "build: unchanged"; return 0; fi
  npm run -s i18n:pseudo > "$OUT/pseudo.log" 2>&1
  local key; key=$(node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(async k=>console.log(Buffer.from(await crypto.subtle.exportKey("raw",k.publicKey)).toString("base64url")))')
  NEXT_PUBLIC_I18N_DEV=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key \
    NEXT_PUBLIC_DEMO_SUPABASE_URL=http://127.0.0.1:54322 NEXT_PUBLIC_DEMO_SUPABASE_ANON_KEY=test-anon-key \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_VAPID_PUBLIC_KEY=$key NEXT_TELEMETRY_DISABLED=1 \
    npx next build > "$OUT/build.log" 2>&1 || { echo "build: FAILED"; tail -40 "$OUT/build.log"; return 1; }
  echo "$now" > .next/look-source; echo "build: ok"
}

port_used() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
PIDS=()
take_ports() {
  exec 9>"$LOCK"; flock -w "${LOCK_WAIT:-3000}" 9 || { echo "another look is still running (lock $LOCK)"; exit 3; }
  for p in 3000 54321 54322; do port_used $p && { echo "port $p is in use: stop what runs there first"; exit 3; }; done
}
start() {
  take_ports
  setsid node scripts/mock-supabase.mjs > "$OUT/mock.log" 2>&1 9>&- & PIDS+=($!)
  MOCK_PORT=54322 MOCK_DEMO=1 setsid node scripts/mock-supabase.mjs > "$OUT/mock-demo.log" 2>&1 9>&- & PIDS+=($!)
  SUPABASE_SECRET_KEY=test-secret-key DEMO_SUPABASE_SECRET_KEY=test-secret-key setsid npx next start -p 3000 -H 127.0.0.1 > "$OUT/app.log" 2>&1 9>&- & PIDS+=($!)
  for _ in $(seq 60); do curl -sf -o /dev/null http://127.0.0.1:3000 && return 0; sleep 0.5; done
  echo "the app did not start"; tail -20 "$OUT/app.log"; exit 3
}
stop() { for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill -TERM -- "-$p" 2>/dev/null; done; PIDS=(); sleep 0.3; }
trap stop EXIT; trap 'exit 130' INT TERM

# One check: its whole output goes to a file, its last lines to the terminal.
check() { local name=$1; shift; local t=$SECONDS; if "$@" > "$OUT/$name.log" 2>&1; then echo "PASS $name ($((SECONDS-t))s)"; else echo "FAIL $name ($((SECONDS-t))s, exit $?)"; FAILED=1; fi; grep -v '^$' "$OUT/$name.log" | tail -"${TAIL:-6}" | cut -c1-220 | sed 's/^/    /'; }

case "$MODE" in
  build) build ;;
  with) [ "${1:-}" = "--" ] && shift; build || exit 1; start; "$@" ;;
  alone) [ "${1:-}" = "--" ] && shift; take_ports; "$@" 9>&- ;;
  checks) build || exit 1; FAILED=0; . "$HERE/checks.sh"; exit $FAILED ;;
  *) sed -n 2,15p "${BASH_SOURCE[0]}"; exit 2 ;;
esac
