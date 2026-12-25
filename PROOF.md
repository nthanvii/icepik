# Proof: ICEPik loads faster

**Unfinished (25 December 2026).** The helper functions changed after they were last tried in full, the commands for whole scripts haven't been run yet, and nobody else has checked this file.

Every claim here has a command that shows it. Claims that no command can show are left out, or are listed at the end as not shown. What each change does and why is in `AUDIT.md`, under the same item number.

Stage 1 (loading) is on the branch `refactor/1-loading`, from `0b2af95` (24 December 2026) to `fd76638`. The checks never reach a real service: the database is a stand-in on this machine, map tiles are made up, and everything else has a proxy at an address where nothing answers.

## Before you start

You need Node.js 22, git, curl and Playwright with Chromium, installed where `require("playwright")` finds it from any folder. For 9.2 you also need Postgres 15 or newer. `npm ci` and the build use the internet (packages, and two fonts from Google). Paste this once:

```bash
# Paste into bash, in a fresh clone of the repository. Everything goes to
# ../proof/<commit>. END is the last commit of stage 1 that changes code.
END=fd76638
export NEXT_TELEMETRY_DISABLED=1
unset NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_DEMO_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_CARTO_KEY
REPO=$(git rev-parse --show-toplevel); P=$(dirname "$REPO")/proof; mkdir -p "$P"

# With a proxy where nothing answers, so that a check reaches nothing real.
X=http://127.0.0.1:9; OFFLINE=(env HTTPS_PROXY=$X HTTP_PROXY=$X https_proxy=$X http_proxy=$X NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost)

# build <commit> [dev]: that commit in a folder of its own, built against the stand-ins.
# dev: with the made-up language en-XA.
# Folders with the same package-lock.json share their packages.
install() {
  local d=$P/$1$2 o; [ -d "$d/node_modules/next" ] && return
  [ -d "$d" ] || git -C "$REPO" worktree add -q -f --detach "$d" "$1" || return
  for o in "$P"/*/; do
    [ -d "$o/node_modules/next" ] && cmp -s "$o/package-lock.json" "$d/package-lock.json" && cp -al "$o/node_modules" "$d/node_modules" 2>/dev/null && return
  done
  (cd "$d" && npm ci --no-audit --no-fund) > "$d.log" 2>&1 || { tail "$d.log"; return 1; }
}
build() {
  local d=$P/$1$2; [ -f "$d/.next/BUILD_ID" ] && return
  install "$@" || return
  local key; key=$(node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(async k=>console.log(Buffer.from(await crypto.subtle.exportKey("raw",k.publicKey)).toString("base64url")))')
  (cd "$d" && { [ -z "$2" ] || { npm run -s i18n:pseudo; export NEXT_PUBLIC_I18N_DEV=1; }; } &&
    NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key \
    NEXT_PUBLIC_DEMO_SUPABASE_URL=http://127.0.0.1:54322 NEXT_PUBLIC_DEMO_SUPABASE_ANON_KEY=test-anon-key \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_VAPID_PUBLIC_KEY=$key npx next build) >> "$d.log" 2>&1 && echo "built $1$2" || { tail "$d.log"; return 1; }
}

# serve <commit> [port]: starts that build. standins <commit>: starts its two
# stand-in databases. stop: stops everything started here.
used() { curl --noproxy '*' -s -o /dev/null "http://127.0.0.1:$1/"; }
serve() {
  local port=${2:-3000}; used "$port" && { echo "port $port is in use"; return 1; }
  (cd "$P/$1" && exec "${OFFLINE[@]}" SUPABASE_SECRET_KEY=test-secret-key DEMO_SUPABASE_SECRET_KEY=test-secret-key node node_modules/next/dist/bin/next start -p "$port" -H 127.0.0.1) > "$P/app-$port.log" 2>&1 & PIDS+=" $!"
  for _ in $(seq 100); do used "$port" && return; sleep 0.2; done
}
standins() {
  used 54321 && { echo "port 54321 is in use"; return 1; }
  (cd "$P/$1" && exec "${OFFLINE[@]}" node scripts/mock-supabase.mjs) > "$P/mock.log" 2>&1 & PIDS+=" $!"
  (cd "$P/$1" && exec "${OFFLINE[@]}" MOCK_PORT=54322 MOCK_DEMO=1 node scripts/mock-supabase.mjs) > "$P/demo.log" 2>&1 & PIDS+=" $!"
  for _ in $(seq 50); do used 54321 && used 54322 && return; sleep 0.1; done
}
stop() { kill $PIDS 2>/dev/null; wait $PIDS 2>/dev/null; PIDS=; }

# try <app> <scripts> <command>: runs a check, as it is in the commit <scripts>,
# on the build of the commit <app> ("dev" behind it: with the language en-XA).
# alone: the same for a check that starts its own servers, or needs none.
# STANDIN=<commit> takes the stand-in database from another commit.
prepare() { # build or install, <app>, <scripts>
  local dev=; [[ $2 == *dev ]] && dev=dev
  $1 "${2%dev}" $dev || return
  shift
  git -C "$P/$1" diff --quiet "$2" -- scripts || git -C "$REPO" archive "$2" scripts | tar -x -C "$P/$1"
  [ -z "$STANDIN" ] || git -C "$REPO" show "$STANDIN:scripts/mock-supabase.mjs" > "$P/$1/scripts/mock-supabase.mjs"
}
run() { (cd "$P/$1" && "${OFFLINE[@]}" bash -c "$2") | grep -E "^(FAIL|SKIP|Stopped|summary)"; }
try() { prepare build "$1" "$2" && standins "$1" && serve "$1" && run "$1" "$3"; stop; }
alone() { prepare install "$1" "$2" && run "$1" "$3"; }

# speed <options>: measures 0b2af95 and the end of stage 1, taking turns.
speed() {
  build 0b2af95 && build $END && standins $END && serve 0b2af95 3000 && serve $END 3100 &&
    node "$P/$END/scripts/measure-speed.mjs" --url http://127.0.0.1:3000 --compare http://127.0.0.1:3100 --labels 0b2af95,$END "$@"
  stop
}

# largest <commit>: the longest files of code and styles, in lines.
largest() {
  git -C "$REPO" ls-tree -r --name-only "$1" -- app lib scripts | grep -E '\.(tsx?|css|mjs)$' |
    while read -r f; do echo "$(git -C "$REPO" show "$1:$f" | wc -l) $f"; done | sort -rn | head -8
}
```

`try A B "command"` builds the commit A in a folder of its own, takes the check from the commit B, starts the app and the stand-ins, and prints what failed and the totals (checks, passed, failed).

## Speed

The middle of 7 runs, and the range. "Faster" means that the two ranges don't overlap. Both builds were measured in the same sitting, taking turns, at a slowdown of 3.65 found by calibration. Every run is in `docs/speed/stage-1.json`.

| Name | What | `0b2af95` | `fd76638` | |
|---|---|---|---|---|
| `terms` | The terms and "I agree" are painted | 2783 (2747 to 2866) ms | 638 (628 to 682) ms | faster |
| `kb` | Downloaded until then | 575.5 KB | 238.9 KB | smaller |
| `js` | ...scripts among it | 316.0 KB | 151.4 KB | smaller |
| `agree` | From "I agree" to the first pin | 1290 (1246 to 1373) ms | 1151 (1106 to 1213) ms | faster |
| `agree-read` | ...after 5 seconds of reading | 1038 (942 to 1112) ms | 1076 (847 to 1127) ms | no proven difference |
| `pin` | First pin, returning person, empty cache | 3720 (3604 to 3790) ms | 3095 (3056 to 3218) ms | faster |
| `pin-kb` | Downloaded before it | 987.4 KB | 415.9 KB | smaller |
| `pin-cached` | First pin, full cache | 2560 (2182 to 2996) ms | 1637 (1556 to 1916) ms | faster |
| `blocked` | Main thread blocked, empty cache | 1138 (961 to 1264) ms | 1086 (982 to 1353) ms | no proven difference |

The taps (`key`, `move`, `form`, `card`, `menu`, `settings`) show no proven difference.

```bash
speed --calibrate --runs 7
```

## Every check, on the end of stage 1

Run in parts on 25 December 2026 (checks, passed, failed), added up here. A script that runs as a whole counts a few checks less. The numbers of the whole runs with the commands below are still missing.

| Check | Result in parts | Command |
|---|---|---|
| `setup-flows.mjs` | 234, 234, 0 | `try fd76638 fd76638 "node scripts/setup-flows.mjs"` |
| `recovery-flows.mjs` | 92, 92, 0 | `try fd76638 fd76638 "node scripts/recovery-flows.mjs"` |
| `photo-flows.mjs` | 163, 163, 0 | `try fd76638 fd76638 "node scripts/photo-flows.mjs"` |
| `alerts-flows.mjs` | 152, 152, 0 | `alone fd76638 fd76638 "node scripts/alerts-flows.mjs"` |
| The demo's SQL | 7, 7, 0 | `alone fd76638 fd76638 "node scripts/demo-sql-check.mjs"` |
| Layout, 7 sizes | 0 differences in 286 screens | `try fd76638 fd76638 "node scripts/capture-layout.mjs --compare"` |
| Accessibility, 9 sizes, light and dark | 5 failures, all known: 3 are item 10.2 (360x667, light), 2 are item 10.3 (320x200) | `try fd76638 fd76638 "node scripts/a11y-audit.mjs"` |
| Glass and lamp colours | 566, 566, 0 | `alone fd76638 fd76638 "node scripts/glass-contrast.mjs"` |
| Change of language, build with `en-XA` | 5, 5, 0 | `try fd76638dev fd76638 "node scripts/setup-flows.mjs --only language"` |

## Bugs fixed

Each check fails on the first commit and passes on the second. The numbers are checks, passed, failed.

| Item | Bug | Fails on | Passes on | Command, with the commit in place of C |
|---|---|---|---|---|
| 4.44 | A double tap on a photo's tile covered the photo, or added a cover | `240daf5`: 25, 22, 3 | `c802b40`: 25, 25, 0 | `try C 5e07bac "node scripts/photo-flows.mjs --only twice"` |
| 9.2 | The demo's SQL file couldn't run after the schema | `0b2af95`: 7, 2, 5 | `08d4609`: 7, 7, 0 | `alone C 08d4609 "node scripts/demo-sql-check.mjs"` |
| 1.20 | A page fetched ahead of time came without its protective headers | `3b7f531`: 16, 15, 1 | `a779943`: 16, 16, 0 | `alone C a779943 "node scripts/alerts-flows.mjs --only headers"` |
| 3.10 | After the area's outline failed to load once, no pin asked for it again, and the form didn't open | `08d4609`: 5, 3, 2 | `2ba2997`: 5, 5, 0 | `try C 4046b11 "node scripts/setup-flows.mjs --only outline"` |
| 3.10 | ...and the map's next move didn't ask for it either | `a779943`: 5, 4, 1 | `2ba2997`: 5, 5, 0 | the same |
| 2.4 | A position found before the map had started was forgotten | `2ba2997`: 5, 4, 1 | `4c0e815`: 5, 5, 0 | `try C 4c0e815 "node scripts/setup-flows.mjs --only loading"` |
| 1.11 | A change of language built the map and the open dialog again | `4c0e815`: 4, 2, 2 | `a17e612`: 4, 4, 0 | `try Cdev a17e612 "node scripts/setup-flows.mjs --only language"` |
| 2.3 | When the map's code didn't arrive, the list said "Loading sightings…" for ever | `a17e612`: 9, 5, 4 | `746ac2f`: 9, 9, 0 | `try C 746ac2f "node scripts/setup-flows.mjs --only loading"` |
| 1.10 | While the sign-in service was down, the page waited 25 seconds or more for it | `dff9f66`: 11, 4, 7 | `4a63146`: 11, 11, 0 | `try C 4a63146 "node scripts/recovery-flows.mjs --only outage"` |
| 1.27 | See `AUDIT.md` | `914ad74`: 20, 17, 3 | `599caaf`: 20, 20, 0 | `try C 5681421 "node scripts/recovery-flows.mjs --only outage"` |
| 1.29 | See `AUDIT.md` | `86b6685`: 40, 35, 5 with the check of `43e2504` | `43e2504`: 40, 40, 0 with it; with this command still to be run | `try C fd76638 "node scripts/recovery-flows.mjs --only outage"` |
| 1.32 | "Try again" without a connection ended on the browser's error page | `8e0d159`: 26, 24, 2 | `175ab58`: 26, 26, 0 | `try C 175ab58 "node scripts/setup-flows.mjs --only loading"` |
| 1.33 | The browser's toolbar lost its colour when a tool changed the terms early | `43e2504`: 21, 20, 1 | `8e0d159`: 21, 21, 0 | `try C 8e0d159 "node scripts/setup-flows.mjs --only theme"` |
| 2.49 | "Submit a report" pressed before the account could be read gave no sign, then started by itself (my change) | `e5751e9`: stops, 2 fail | `d2a940c`: 31, 31, 0 | `try C d2a940c "node scripts/setup-flows.mjs --only loading"` |
| 2.50 | A dialog whose code came late opened over what the person went on to do (my change) | `d2a940c`: 36, 32, 4 | `1851c13`: 36, 36, 0 | `try C 1851c13 "node scripts/setup-flows.mjs --only loading"` |
| 2.50 | ...also after Ctrl+K, Back or a double click | `1851c13`: 39, 36, 3 | `acbcbcb`: 39, 39, 0 | `try C acbcbcb "node scripts/setup-flows.mjs --only loading"` |
| 2.50 | ...and a double press opened something else behind it | `77f477d`: 19, 17, 2 | `4046b11`: 19, 19, 0 | `try C 4046b11 "node scripts/setup-flows.mjs --only waiting"` |
| 2.54 | After a short loss of connection at the start, live updates came back late while the list looked live (my change) | `acbcbcb`: 18, 16, 2 | `77f477d`: 18, 18, 0 | `try C e7fa919 "node scripts/setup-flows.mjs --only waiting"` |

5.29 was a fault of the stand-in, not of the app: it ended accounts that Supabase keeps. The same check on the same build, with the old stand-in (20, 17, 3) and with the new one (20, 20, 0):

```bash
STANDIN=b4ca377 try 175ab58 5681421 "node scripts/recovery-flows.mjs --only outage"
try 175ab58 5681421 "node scripts/recovery-flows.mjs --only outage"
```

## The largest files

| `0b2af95` | `fd76638` |
|---|---|
| 8,075 `app/globals.css` | 7,075 `app/globals.css`, and 1,094 `app/base.css` |
| 2,839 `app/_components/map-app.tsx` | 2,957 `app/_components/map-app.tsx` |
| 1,378 `scripts/alerts-flows.mjs` | 1,385 `scripts/alerts-flows.mjs` |
| 1,321 `app/_components/settings-dialog.tsx` | 1,321 `app/_components/settings-dialog.tsx` |
| 997 `scripts/setup-flows.mjs` | 1,629 `scripts/setup-flows.mjs` |
| 959 `scripts/photo-flows.mjs` | 1,551 `scripts/photo-flows.mjs` |

```bash
largest 0b2af95
largest fd76638
```

## What went badly

- **The first pin misses its target.** It comes after 3.1 s instead of 2.5 s or less. That target is due at the end of stage 2. Before the pin the phone still downloads about 415 KB, and running the code takes longer than the download.
- **The main thread is still blocked** for about 1.1 s, against the goal of 0.3 s. That is stage 2 as well.
- **`map-app.tsx` got longer**, not shorter: 2,839 lines before, 2,957 now. Waiting for code that comes later needs code of its own. The file is split in stage 2.
- **Bugs that my changes caused**, all found by the reviews and fixed before the stage ended: 2.49, 2.50, 2.54, 1.32, 1.33, and 1.28, which can't happen before a second language is on. The fix of 2.50 took three rounds: the first forgot Back, Ctrl+K and a double click, and the second got the double click only half right.
- **Side effects that stay**, all rare, as the owner decided: 1.31, 2.48, 2.51, 2.53 and 2.56. 2.55 is older, but lasts longer now, and is for stage 3.
- **A change that brought nothing:** 1.9 (the font asked for ahead of the code) showed no gain and was left out.
- **In between it was slower:** after 1.1 the wait after "I agree" was about 0.7 s longer than before. Loading the map's files while the terms are read (1.2) and the pins before the map (3.4) brought it below the old time.
- **Checks that were wrong:** the stand-in for Supabase lost accounts that the real one keeps, so a check failed by chance (5.29). The new check for 3.10 tried only half of the fix, the one for 4.44 never touched the photo itself, and the one for "nothing is sent before I agree" missed a connection opened by the very first script. All are corrected.

## Not shown by a command here

- 1.28, a language whose file failed once: it needs a second language, and none is switched on. It was tried in a scratch copy with Spanish on.
- 5.5, a check that typed into the wrong field: it happened about once in 160 tries on a busy machine, so one run shows nothing.
- What 1.27 and 1.29 are about: `AUDIT.md` tells it once they are live.
- Real iPhones and Android phones, Safari and Firefox, a real Supabase project, and Vercel. Every number here is from Chromium on a slowed computer.
- The videos of both visits, before and after, are with the owner and not in the repository.
