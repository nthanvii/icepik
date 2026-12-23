#!/usr/bin/env bash
# Runs one command against its own copy of the app and its stand-in databases,
# in a network of its own (unshare -n), so several can run at the same time on
# the same ports. The worktree has to be built (run-look.sh build).
#   iso.sh <worktree> <name> [--no-app] -- <command…>   output: <worktree>/i18n-out/run/<name>.log
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WT="$(cd "$1" && pwd)"; NAME=$2; shift 2; APP=1; [ "$1" = "--no-app" ] && { APP=0; shift; }; [ "$1" = "--" ] && shift
export HERE WT NAME APP NODE_PATH="${NODE_PATH_PLAYWRIGHT:-/opt/node22/lib/node_modules}"
mkdir -p "$WT/i18n-out/run"
unshare -n --pid --fork --kill-child bash -c '
  cd "$WT"; python3 "$HERE/lib/loopback.py"; OUT="$WT/i18n-out/run"
  if [ $APP = 1 ]; then
    node scripts/mock-supabase.mjs >/dev/null 2>&1 &
    MOCK_PORT=54322 MOCK_DEMO=1 node scripts/mock-supabase.mjs >/dev/null 2>&1 &
    SUPABASE_SECRET_KEY=test-secret-key DEMO_SUPABASE_SECRET_KEY=test-secret-key npx next start -p 3000 -H 127.0.0.1 > "$OUT/$NAME.app.log" 2>&1 &
    for _ in $(seq 120); do curl -sf -o /dev/null http://127.0.0.1:3000 && break; sleep 0.5; done
  fi
  t=$SECONDS; "$@" > "$OUT/$NAME.log" 2>&1; code=$?
  echo "$([ $code = 0 ] && echo PASS || echo FAIL) $NAME ($((SECONDS-t))s, exit $code)"; exit $code' _ "$@"
code=$?; [ "${TAIL:-0}" -gt 0 ] && grep -v '^$' "$WT/i18n-out/run/$NAME.log" | tail -"$TAIL" | cut -c1-240 | sed 's/^/    /'; exit $code
