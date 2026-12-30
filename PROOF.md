# Proof: ICEPik loads faster

**All three required speed targets are met, in English, Spanish and Indonesian, but the first pin only by a little.** In English the first pin, the hardest target, comes after 2.36 s instead of 3.65; it may take 2.5. In eleven of fourteen sittings the middle was under 2.5 s, in every language measured in them. In the other three, all the checker's, it was between 2.50 and 2.57 s; the computer was then probably at the slow end of what the brief allows. See "Speed".

Three stages are done. "Before" is `0b2af95` (24 December 2026), where all this work started. So the difference also holds pull request 38, the photo covers.

- Stage 1, loading: from `c328fd0` to `fd76638`, merged with pull request 40 (`2e7cdc9`).
- Stage 2, the map: from `2e7cdc9` to `d572e19`, merged with pull request 41.
- Between them and stage 3, pull requests 42 and 43 brought the Translate button (switched off until it has its key) and what came with it.
- Stage 3, bugs, texts and styles: from `704cf87` to `86a9a64`, the commit that everything here was measured and checked on. After it came small fixes from the review of pull request 45 (`7372be0`, `e92dfa0`, `707ac5f`, `dc0c973`, `c0ec671` and `a8ac076`), whose own checks passed on this branch (`photo-flows.mjs --only lost,form,slow,since` and `setup-flows.mjs --only loading,crash`), documents, a correction in one check (`ced97fd`), and `main` with pull request 44, the database's part: its files, the function that deletes photo files, the stand-in database and the types that go with them. Then came `main` with pull request 48: the database upkeep, a longer privacy notice and one changed text in the setup (`sql-check.mjs` and `setup-flows.mjs --only terms,crash` passed with it). Last came small fixes from the review of pull request 46 (`e6a0d80`, `7baa8fd` and `5f47eb3`). With them passed `recovery-flows.mjs --only security,nokey,lost,sessions`, `setup-flows.mjs --only alerts,messages`, `alerts-flows.mjs --only sync,teardown` and the layout comparison in English; the speed wasn't measured again. After the review of pull request 47 came a clearer hint for one alert option (`81a1d61`) and `353828e`, which lets the build notice a change of the text list and corrects two checks. With them passed `alerts-flows.mjs --only screen,sync`, `setup-flows.mjs --only focus`, `style-flows.mjs` and the layout comparison in English. It has five branches: `refactor/3-database`, `refactor/3-reports`, `refactor/3-database-upkeep`, `refactor/3-accounts` and `refactor/3-styles`. The last two hold everything before them; the bugs of the database have rows of their own.

This file starts with the last version. The tables of stage 2 and stage 1 are further down, as they were.

The tables have a command for every row. What no command shows says so, or is listed at the end. What each change does and why is in `AUDIT.md`, under the same item number. "The checker" is an agent that had only the repository and this file, built the versions from a fresh checkout and ran the commands of stage 3 again, on 29 December 2026. What it found wrong is corrected. For stages 1 and 2 other agents did the same, on 25 and 26 December: four of them checked `01b2b52`, the build before the font came later for people who come back (1.9), and the fifth `d572e19`. Their runs are in `docs/speed/`.

"The brief" is the owner's task for this work. It isn't in the repository. It asks for the targets in the speed table, on a phone and connection as `scripts/measure-speed.mjs` describes them: there the first pin of `0b2af95` comes after 3.7 seconds. "I" is the agent that did the work.

The checks never reach a real service: the database is a stand-in on this machine, map tiles are made up, and everything else has a proxy at an address where nothing answers.

## Before you start

The commits named here are on the branches `refactor/1-loading`, `refactor/2-map`, `refactor/3-database` and `refactor/3-styles`. `main` holds each merged part as one commit, so the commands need those branches to stay.

You need Node.js 22, git, curl and Playwright with Chromium, installed where `require("playwright")` finds it from any folder. For the database's checks you also need Postgres 15 or newer. `npm ci` uses the internet, and so does the build of every commit before `76660fb` (two fonts from Google; since then they are in the repository). Paste this once:

```bash
# Paste into bash, in a fresh clone of the repository. Everything goes to
# ../proof/<commit>; the layout check also writes pictures to /tmp/icepik-capture. END is the end of stage 3,
# TOOLS the commit that the measuring script is taken from.
END=86a9a64 TOOLS=86a9a64
export NEXT_TELEMETRY_DISABLED=1
unset NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_DEMO_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_CARTO_KEY
REPO=$(git rev-parse --show-toplevel); P=$(dirname "$REPO")/proof; mkdir -p "$P"

# With a proxy where nothing answers, so that a check reaches nothing real.
X=http://127.0.0.1:9; OFFLINE=(env HTTPS_PROXY=$X HTTP_PROXY=$X https_proxy=$X http_proxy=$X NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost)

# build <commit> [dev|key]: that commit in a folder of its own, built against the stand-ins.
# dev: with the made-up language en-XA, and with every language open to the
# checks. key: with a key for Cloudflare's security check.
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
  (cd "$d" && { [ "$2" != dev ] || { npm run -s i18n:pseudo && export NEXT_PUBLIC_I18N_DEV=1; }; } &&
    NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key \
    NEXT_PUBLIC_DEMO_SUPABASE_URL=http://127.0.0.1:54322 NEXT_PUBLIC_DEMO_SUPABASE_ANON_KEY=test-anon-key \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=$([ "$2" = key ] && echo stand-in) NEXT_PUBLIC_VAPID_PUBLIC_KEY=$key npx next build) >> "$d.log" 2>&1 && echo "built $1$2" || { tail "$d.log"; return 1; }
}

# serve <commit> [port]: starts that build. standins <commit>: starts its two
# stand-in databases. stop: stops everything started here.
used() { curl --noproxy '*' -s -o /dev/null "http://127.0.0.1:$1/"; }
serve() {
  local port=${2:-3000}; used "$port" && { echo "port $port is in use"; return 1; }
  (cd "$P/$1" && exec "${OFFLINE[@]}" SUPABASE_SECRET_KEY=test-secret-key DEMO_SUPABASE_SECRET_KEY=test-secret-key node node_modules/next/dist/bin/next start -p "$port" -H 127.0.0.1) > "$P/app-$port.log" 2>&1 & PIDS+=" $!"
  for _ in $(seq 100); do used "$port" && return; sleep 0.2; done
  echo "nothing answers on port $port"; return 1
}
standins() {
  used 54321 && { echo "port 54321 is in use"; return 1; }
  (cd "$P/$1" && exec "${OFFLINE[@]}" node scripts/mock-supabase.mjs) > "$P/mock.log" 2>&1 & PIDS+=" $!"
  (cd "$P/$1" && exec "${OFFLINE[@]}" MOCK_PORT=54322 MOCK_DEMO=1 node scripts/mock-supabase.mjs) > "$P/demo.log" 2>&1 & PIDS+=" $!"
  for _ in $(seq 50); do used 54321 && used 54322 && return; sleep 0.1; done
  echo "the stand-ins don't answer"; return 1
}
stop() { kill $PIDS 2>/dev/null; wait $PIDS 2>/dev/null; PIDS=; }

# try <app> <scripts> <command>: runs a check, as it is in the commit <scripts>,
# on the build of the commit <app> ("dev" or "key" behind it: see build).
# alone: the same for a check that starts its own servers, or needs none.
# STANDIN=<commit> takes the stand-in database from another commit.
# The app's own output is in ../app-3000.log, the check's in ../check.log.
prepare() { # build or install, <app>, <scripts>
  local kind=; [[ $2 =~ (dev|key)$ ]] && kind=${BASH_REMATCH[1]}
  $1 "${2%$kind}" $kind || return
  shift
  git -C "$P/$1" diff --quiet "$2" -- scripts || (set -o pipefail; git -C "$REPO" archive "$2" scripts | tar -x -C "$P/$1") || return
  if [ -n "$STANDIN" ]; then git -C "$REPO" show "$STANDIN:scripts/mock-supabase.mjs" > "$P/$1/scripts/mock-supabase.mjs"; fi
}
run() { # prints what was skipped, the totals with what failed, and the exit code
  local s log=$P/check.log; (cd "$P/$1" && "${OFFLINE[@]}" bash -c "$2") > "$log" 2>&1; s=$?
  if grep -q "^summary" "$log"; then grep -E "^(SKIP|Skipped)|states skipped" "$log"; sed -n '/^summary/,$p' "$log"
  else echo "NO TOTALS: the check didn't finish"; grep -E "^(FAIL|Stopped)" "$log" || tail -5 "$log"; fi
  echo "exit $s"; return $s
}
try() { local s; prepare build "$1" "$2" && standins "$1" && serve "$1" && run "$1" "$3"; s=$?; stop; return $s; }
alone() { prepare install "$1" "$2" && run "$1" "$3"; }

# speed <options>: measures 0b2af95 and END, taking turns. NEW=<commit> takes that
# commit in END's place, BASE=<commit> one in the place of 0b2af95. Ends with 1
# when a target or goal is missed.
speed() {
  local s new=${NEW:-$END} base=${BASE:-0b2af95}
  build $base && build $new && standins $END && serve $base 3000 && serve $new 3100 &&
    install $TOOLS && "${OFFLINE[@]}" node "$P/$TOOLS/scripts/measure-speed.mjs" --out "$P/speed.json" --url http://127.0.0.1:3000 --compare http://127.0.0.1:3100 --labels $base,$new "$@"
  s=$?; stop; return $s
}

# largest <commit>: the longest files of code and styles, in lines.
largest() {
  git -C "$REPO" ls-tree -r --name-only "$1" -- app lib scripts | grep -E '\.(tsx?|css|mjs)$' |
    while read -r f; do echo "$(git -C "$REPO" show "$1:$f" | wc -l) $f"; done | sort -rn | head -8
}
```

`try A B "command"` builds the commit A in a folder of its own, takes the check from the commit B, starts the app and the stand-ins, and prints the totals (checks, passed, failed), then what failed, then the exit code. A check that stops before its end prints `NO TOTALS` and what had failed until then. The tables below call that "stops". The details of a failure are in `../proof/check.log`, until the next command writes over it. If it says that the stand-ins don't answer, another program may have taken one of their ports for a moment (54321 and 54322): wait a minute and repeat it. Otherwise look at `mock.log`, `demo.log` and `app-3000.log` beside it.

The checks for alerts and for the Translate button start `next dev`, not the production build. `next dev` adds some lines to `AGENTS.md` in the copy under `../proof`; your clone stays as it is.

## Speed

The middle of 7 runs, and the range. "Faster" means that the two ranges don't overlap. "Not slower" means at most 5 percent or 50 ms more, whichever is larger. Both builds were measured in the same sitting, taking turns, at a slowdown of 5.2 found by calibration: at that slowdown the first pin of `0b2af95` comes after about 3,700 ms, as the brief says. Every run is in `docs/speed/stage-3/`: mine for this table in `en.json`, the checker's in the files that begin with `checker`, and the others where they are named below. "Stage 2" is the middle of that stage's own sitting, so compare it only roughly.

```bash
speed --calibrate --runs 7
```

This takes about 17 minutes, and nothing else may run meanwhile. The number before `true` in its line `ran` is the slowdown it found. If it finds none it says `not-calibrated` and ends with 2: run it again (an older `speed.json` is still there then). It ends with 1 as long as a goal is missed. Every run is in `../proof/speed.json`, until the next `speed` writes over it. Calibrating is loose, because 100 ms more or less are accepted, and a slowdown fits only one computer at one hour. So the times for tapping and `blocked` are only good to 20 to 40 percent from one sitting to the next, and `move` can be off by half. Compare the two builds of one sitting, not one build with a number from another.

| Name | What | `0b2af95` | Stage 2 | `86a9a64` |  | The checker, `86a9a64` | Target |
|---|---|---|---|---|---|---|---|
| `pin` | First pin, returning person, empty cache | 3645 (3555 to 3704) ms | 2461 ms | 2360 (2258 to 2414) ms | faster | 3804 → 2493 ms | 2500: met |
| `terms` | The terms and "I agree" are painted | 2742 (2693 to 2800) ms | 661 ms | 616 (604 to 643) ms | faster | 2817 → 641 ms | 1500: met |
| `kb` | Every file asked for until then and until "I agree" reacts | 575.5 KB | 239.9 KB | 244.5 KB | smaller | 575.5 → 244.5 KB | 275: met |
| `js` | Scripts among `kb` | 316.0 KB | 152.3 KB | 155.5 KB | smaller | 316.0 → 155.5 KB | 185: met |
| `reacts` | "I agree" reacts to a tap | 2779 (2718 to 2833) ms | 2282 ms | 1980 (1928 to 2062) ms | faster | 2861 → 2076 ms | not slower: met |
| `agree` | From "I agree", tapped at once, to the first pin | 1205 (1108 to 1271) ms | 1027 ms | 950 (905 to 983) ms | faster | 1292 → 996 ms | not slower: met |
| `agree-read` | ...tapped after 5 seconds of reading | 900 (860 to 949) ms | 836 ms | 464 (379 to 892) ms | no proven difference | 1053 → 539 ms | not slower: met |
| `blocked` | Main thread blocked until the page is quiet, returning person, empty cache | 899 (785 to 1111) ms | 1309 ms | 1012 (814 to 1094) ms | no proven difference | 1326 → 1352 ms | 300: missed |
| `key` | A key in the search | 232 (192 to 248) ms | 64 ms | 112 (88 to 144) ms | faster | 280 → 136 ms | 200: met |
| `move` | Moving the map with 200 pins | 181 (156 to 194) ms | 252 ms | 233 (187 to 365) ms | no proven difference | 222 → 265 ms | 200: missed |
| `card` | Opening a pin | 488 (416 to 512) ms | 384 ms | 304 (248 to 344) ms | faster | 584 → 344 ms | 200: missed |
| `settings` | Opening Settings | 240 (208 to 256) ms | 280 ms | 224 (176 to 256) ms | no proven difference | 264 → 272 ms | 200: missed |
| `form` | Opening the report form | 128 (96 to 136) ms | 144 ms | 120 (104 to 136) ms | no proven difference | 152 → 152 ms | 200: met |
| `menu` | Opening the profile menu | 120 (112 to 152) ms | 136 ms | 128 (120 to 160) ms | no proven difference | 136 → 176 ms | 200: met |
| `later` | Downloaded in the background after `kb`, before the tap on "I agree" | 0.0 KB | not compared | 125.4 KB | more | 0.0 → 125.4 KB |  |
| `pin-kb` | Asked for before the first pin, returning person, empty cache | 987.4 KB | not compared | 410.1 KB | smaller | 987.4 → 410.1 KB |  |
| `pin-cached` | First pin, full cache | 2106 (1976 to 2424) ms | 1495 ms | 1257 (1052 to 1400) ms | faster | 2690 → 1569 ms |  |

- Stage 3 was about bugs, texts and styles. Only its last change was meant to make the start faster: see "The first pin".
- Goals missed: `blocked`, `move`, `card` and `settings`. They are goals, not required targets.
- `move` is the slowest single picture of a drag, so it jumps around. In this sitting the new build is the slower one again, as in stage 2, and the ranges overlap. What was found out about it then is under "Stage 2: the speed table of its end". Stage 3 didn't touch the drawing of the map.
- `move` misses its goal in English and Spanish. In Indonesian it met it in my sitting (182 ms) and missed it in the checker's (334 ms). The runs of one sitting go from 187 to 365 ms.
- The checker's column is from its own sitting, at a slowdown of 6.25. So its times for tapping are longer, for both builds.
- Opening a pin is faster than on `0b2af95`. For `settings` and `blocked` no difference is proven; `blocked` looks a little worse.

### The first pin

An earlier version of this file, for `d1cb5fa`, called this target met: my own sitting gave 2,468 ms. The checker's three sittings then gave 2,512 to 2,535 ms, and in Spanish and Indonesian 2,511 and 2,520 (`checker-before-*.json`). So the first pin was right on the line. I looked for what could go and found three things:

- Since Spanish and Indonesian are switched on, the page no longer asked early for its texts, in any language (1.12).
- Stage 3's styles had grown past Leaflet, the map's largest file. So Leaflet was asked for among the first again (1.47).
- The texts of Settings, the setup, the recovery key, the report form and Know Your Rights came before the first pin, although nobody can see them yet (1.48). They come with the code of those dialogs now. Nobody is shown less: a dialog opens only once both are there, as before.

Together that is 9 to 10 KB less before the first pin, and a little less time: in turns with `d1cb5fa`, 61 to 81 ms in my sitting and 17 to 61 ms in the checker's. It was less in all six comparisons, but the ranges overlap in each, so by the rule of this file it isn't proven. Every sitting since then, by the slowdown and by what `0b2af95` took in it. The middle, and the range:

| Who, when (UTC), file | Slowdown | `0b2af95` in the same sitting | English | Spanish | Indonesian | Over 2,500 |
|---|---|---|---|---|---|---|
| I, 17:38, `en.json` | 5.2 | 3645 (3555 to 3704) ms | 2360 (2258 to 2414) ms |  |  | 0 of 7 |
| I, 17:54, `first-pin.json` | 5.2 | not in it | 2352 (2296 to 2424) ms | 2355 (2255 to 2421) ms | 2369 (2324 to 2412) ms | 0 of 21 |
| I, 18:04, `es.json` | 5.2 | not in it |  | 2380 (2334 to 2474) ms |  | 0 of 7 |
| I, 18:18, `id.json` | 5.2 | not in it |  |  | 2360 (2308 to 2445) ms | 0 of 7 |
| The checker, 19:39, `checker-en.json` | 6.25 | 3804 (3720 to 3851) ms | 2493 (2442 to 2636) ms |  |  | 3 of 7 |
| The checker, 19:56, `checker-first-pin.json` | 6.25 | not in it | 2525 (2447 to 2564) ms | 2499 (2432 to 2533) ms | 2529 (2435 to 2577) ms | 12 of 21 |
| The checker, 20:07, `checker-es.json` | 6.25 | not in it |  | 2572 (2422 to 2600) ms |  | 5 of 7 |
| The checker, 20:21, `checker-id.json` | 6.25 | not in it |  |  | 2543 (2435 to 2601) ms | 6 of 7 |
| The checker, 20:35, `checker-again.json` | 5.6 | 3694 (3634 to 3792) ms | 2454 (2373 to 2506) ms |  |  | 2 of 7 |
| I, 20:56, `quiet-en.json` | 5.3 | 3633 (3550 to 3675) ms | 2327 (2273 to 2382) ms |  |  | 0 of 7 |
| I, 21:22, `quiet-all.json` | 5.6 | 3635 (3543 to 3729) ms | 2302 (2256 to 2363) ms | 2325 (2242 to 2424) ms | 2348 (2276 to 2473) ms | 0 of 27 |
| I, 21:37, `late-en.json` | 6 | 3690 (3619 to 3750) ms | 2452 (2366 to 2512) ms |  |  | 1 of 7 |
| I, 21:42, `late-all.json` | 6 | not in it | 2448 (2399 to 2597) ms | 2363 (2306 to 2467) ms | 2438 (2333 to 2532) ms | 7 of 27 |
| I, 22:11, `last-turns.json` | 6 | 3681 (3554 to 3806) ms | 2351 (2276 to 2479) ms |  |  | 0 of 24 |

What this shows:

- **In eleven of the fourteen sittings the middle was under 2.5 seconds, in every language that was in them.** Single runs were over it: 13 of 148; over all fourteen sittings 36 of 183.
- **In three it was mostly over:** the checker's from 19:56 to 20:21, with 2,499 to 2,572 ms. The brief asks for conditions in which `0b2af95` takes 3.6 to 3.8 seconds. That version wasn't in those three; at the same slowdown, just before, it had taken 3,804 ms. So the computer was probably at the slow end of what the brief allows, or just past it.
- So under the brief's conditions the target is met, but there is little to spare: 7 to 198 ms in the seven sittings that had `0b2af95`. As a share of the same sitting, the last version needs 63 to 66 percent of the time of `0b2af95`; 2,500 of 3,700 ms would be 67.6. Spanish and Indonesian were measured beside `0b2af95` only in `quiet-all.json`: 64 and 65 percent.
- In `last-turns.json` half of the runs are with the commands of this file and half in a separate network on the same computer, as my own scripts do it, because I had thought that this made the difference between the sittings. It doesn't: 2,328 and 2,365 ms, with `0b2af95` at 3,656 and 3,716. What differs is how fast the computer is at that hour.
- In `quiet-all.json` the rows for `0b2af95` are its English page each time, because it has no other language. `8d608ed` in the two files that begin with `quiet` is `86a9a64` with pull request 44 merged in, which changes nothing in the app itself (see the start of this file).
- Two more sittings were for trying things out, and aren't in the table: a build without four more parts of the page that nobody sees at the start (2,254 against 2,294 ms, the ranges overlap, so I left it), and one with a key for the map's tiles (2,380 against 2,374 ms).

```bash
speed --calibrate --runs 7 --only return
BASE=d1cb5fa speed --runs 7 --lang en,es,id --only return --cpu <n>
```

The checks for the three are in `setup-flows.mjs --only loading`. On `d1cb5fa` it fails 10 checks, three in each language and one more, and then it stops:

```bash
try d1cb5fa 86a9a64 "node scripts/setup-flows.mjs --only loading --server-log ../app-3000.log"
```

### In Spanish and Indonesian

Both languages came with the translation, between stage 2 and stage 3. `0b2af95` has only English, so here the version just before stage 3, `704cf87`, stands in its place. With the slowdown that the sitting above had found, 7 runs for each language, right after it (`docs/speed/stage-3/es.json` and `id.json`).

```bash
BASE=704cf87 speed --runs 7 --lang es --cpu <n>
BASE=704cf87 speed --runs 7 --lang id --cpu <n>
```

| Name | Spanish, `704cf87` | Spanish, `86a9a64` |  | Indonesian, `704cf87` | Indonesian, `86a9a64` |  | Target |
|---|---|---|---|---|---|---|---|
| `pin` | 2498 (2461 to 2559) ms | 2380 (2334 to 2474) ms | no proven difference | 2473 (2406 to 2524) ms | 2360 (2308 to 2445) ms | no proven difference | 2500: met |
| `terms` | 643 (613 to 654) ms | 634 (619 to 703) ms | no proven difference | 638 (620 to 683) ms | 642 (618 to 660) ms | no proven difference | 1500: met |
| `kb` | 243.1 KB | 245.7 KB | more | 242.2 KB | 244.8 KB | more | 275: met |
| `js` | 152.8 KB | 155.5 KB | more | 152.8 KB | 155.5 KB | more | 185: met |
| `reacts` | 2011 (1953 to 2124) ms | 2065 (1994 to 2123) ms | no proven difference | 2014 (1998 to 2111) ms | 2059 (1974 to 2108) ms | no proven difference | not slower: met |
| `agree` | 1089 (1020 to 1283) ms | 1002 (929 to 1052) ms | no proven difference | 1084 (1052 to 1110) ms | 973 (963 to 1057) ms | no proven difference | not slower: met |
| `agree-read` | 512 (422 to 1014) ms | 508 (419 to 569) ms | no proven difference | 473 (434 to 514) ms | 455 (433 to 489) ms | no proven difference | not slower: met |
| `blocked` | 1116 (960 to 1258) ms | 1071 (1031 to 1264) ms | no proven difference | 1059 (971 to 1123) ms | 1082 (945 to 1155) ms | no proven difference | 300: missed |
| `key` | 112 (96 to 136) ms | 120 (104 to 144) ms | no proven difference | 112 (88 to 120) ms | 120 (96 to 144) ms | no proven difference | 200: met |
| `move` | 276 (184 to 354) ms | 334 (177 to 377) ms | no proven difference | 174 (141 to 372) ms | 182 (140 to 358) ms | no proven difference | Spanish 200: missed; Indonesian 200: met |
| `card` | 384 (344 to 400) ms | 336 (296 to 376) ms | no proven difference | 344 (256 to 400) ms | 336 (296 to 392) ms | no proven difference | 200: missed |
| `settings` | 248 (224 to 256) ms | 256 (232 to 288) ms | no proven difference | 240 (216 to 280) ms | 248 (176 to 288) ms | no proven difference | 200: missed |
| `form` | 144 (120 to 160) ms | 120 (112 to 160) ms | no proven difference | 128 (104 to 136) ms | 120 (104 to 152) ms | no proven difference | 200: met |
| `menu` | 160 (144 to 192) ms | 152 (136 to 160) ms | no proven difference | 160 (120 to 168) ms | 144 (128 to 216) ms | no proven difference | 200: met |
| `later` | 155.8 KB | 125.9 KB | smaller | 154.3 KB | 125.0 KB | smaller |  |
| `pin-kb` | 439.1 KB | 411.9 KB | smaller | 436.8 KB | 410.0 KB | smaller |  |
| `pin-cached` | 1311 (1252 to 1377) ms | 1292 (1226 to 1463) ms | no proven difference | 1257 (1130 to 1321) ms | 1305 (1242 to 1352) ms | no proven difference |  |

- The first pin of `86a9a64` in these two languages, in every sitting, is in the table under "The first pin". Compared with `704cf87` in turns, Spanish was between 139 ms faster and 4 ms slower, Indonesian between 28 and 113 ms faster. Stage 3 didn't slow it down; that it made it faster is not proven.
- The checker's own sittings are in `checker-es.json` and `checker-id.json`. Its times are 2 to 27 percent longer than mine, because its slowdown was 6.25 and not 5.2. Only `move` jumps around: 21 percent shorter in Spanish, 84 longer in Indonesian. The sizes are the same, `pin-kb` within 1.2 KB. No target or goal changes sides but two: the first pin, and `move` in Indonesian, 334 ms there and missed.
- 2.6 KB more come until "I agree" reacts, and 27 KB less before the first pin. In one of the checker's 7 first visits in Indonesian, `kb` was 370 KB instead of 245: there the download in the background began before "I agree" reacted.

## Every check on the last version

Run on 29 December 2026 with these commands. The numbers are checks, passed, failed. The scripts have more checks after each stage, so the columns differ. For the numbers of an older commit, put it in place of both commits (`0b2af95`, `fd76638` for stage 1, `d572e19` for stage 2; the database's check was called `demo-sql-check.mjs` then). One is different: the layout of `0b2af95` needs `try 0b2af95 fd76638 "node scripts/capture-layout.mjs --compare"`, because the approved pictures were recorded anew after that commit, for a redesign that `0b2af95` has already.

The first one takes about 22 minutes, `recovery-flows.mjs` 6, `photo-flows.mjs` 10, `alerts-flows.mjs` and the layout 4 each, and the accessibility check about two hours for a language. `setup-flows.mjs` prints `SKIP language`: that part needs a build with every language open, `try 86a9a64dev 86a9a64 "node scripts/setup-flows.mjs --only language --server-log ../app-3000.log"` (9, 9, 0). With `--only <part>` a flow script runs a part of itself (`--help` lists them). The layout and the accessibility check take `--sizes`, `--schemes` and `--states` instead.

| Check | `0b2af95` | `fd76638` | `d572e19` | `86a9a64` | Command |
|---|---|---|---|---|---|
| `setup-flows.mjs` | 135, 135, 0 | 207, 207, 0 | 434, 434, 0 | 646, 646, 0 | `try 86a9a64 86a9a64 "node scripts/setup-flows.mjs --server-log ../app-3000.log"` |
| `recovery-flows.mjs` | 47, 47, 0 | 87, 87, 0 | 122, 122, 0 | 143, 143, 0 | `try 86a9a64 86a9a64 "node scripts/recovery-flows.mjs --server-log ../app-3000.log"` |
| ...with Cloudflare's security check (a stand-in for it) | | | new | 8, 8, 0 | `try 86a9a64key 86a9a64 "node scripts/recovery-flows.mjs --only security --server-log ../app-3000.log"` |
| `photo-flows.mjs` | 92, 92, 0 | 147, 147, 0 | 170, 170, 0 | 271, 271, 0 | `try 86a9a64 86a9a64 "node scripts/photo-flows.mjs"` |
| `alerts-flows.mjs` | 131, 131, 0 | 132, 132, 0 | 170, 170, 0 | 195, 195, 0 | `alone 86a9a64 ced97fd "node scripts/alerts-flows.mjs"` |
| `style-flows.mjs`: selected, pressed and switched-off things, and settings of the device | | | new | 20, 20, 0 | `try 86a9a64 86a9a64 "node scripts/style-flows.mjs"` |
| `translate-flows.mjs`: the Translate button, with a stand-in for Google | | | new | 105, 105, 0 | `alone 86a9a64 86a9a64 "node scripts/translate-flows.mjs"` |
| `push-check.mjs`: the server that sends alerts | | | new | 11, 11, 0 | `alone 86a9a64 86a9a64 "node scripts/push-check.mjs"` |
| The database's files | new | 7, 7, 0 | 7, 7, 0 | 7, 7, 0. On the database's own branch 26, 26, 0. With both together 25, 25, 0 | `alone 86a9a64 86a9a64 "node scripts/sql-check.mjs"`, `alone 76b6248 76b6248 "node scripts/demo-sql-check.mjs"` and `alone ced97fd ced97fd "node scripts/sql-check.mjs"` |
| Glass and lamp colours | 566, 566, 0 | 566, 566, 0 | 566, 566, 0 | 566, 566, 0 | `alone 86a9a64 86a9a64 "node scripts/glass-contrast.mjs"` |
| Layout in English, 7 sizes, light and dark | 0 differences in 286 screens | 0 in 286 | 0 in 286 | 0 differences in 272 screens | `try 86a9a64 86a9a64 "node scripts/capture-layout.mjs --compare"` |
| Layout in Spanish and Indonesian, against `704cf87`, the start of stage 3 | | | | In 272 screens for each language: Indonesian 0 differences, Spanish 5, all on the screens with a recovery key (see below) | below the table |
| Accessibility in English, 9 sizes, light and dark | 4 failures in fewer screens: 10.2 and 10.3 | the same 4 in 1,162 screens | the same 4 in 1,178 screens | 0 failures in 1,328 screens | `try 86a9a64 86a9a64 "node scripts/a11y-audit.mjs --schemes light,dark --sizes 1280x800,1024x768,820x1180,768x1024,390x844,844x390,360x667,320x568,320x200"` |
| ...in Spanish and in Indonesian | | | | 3 failures each in 1,328 screens: 10.2 on one size | the same with `86a9a64dev` for the first commit and `--lang es` or `--lang id` |
| The build | passes | passes | passes | passes | `build 86a9a64` |
| Linter, types and texts | pass | pass | pass | pass | `(cd "$P/86a9a64" && npm run -s lint && npx tsc --noEmit && npm run -s i18n:check; echo "exit $?")`, after the build |

My own runs were on `8a629a4`, and `setup-flows.mjs` on `86a9a64`: what came between the two changes only how the build finds the files that the page asks for early, and that script. The accessibility check ran in full on `5a1ef64`; after that I ran it again on the screens with the lamp behind Log in, in all three languages, without a failure (no command here repeats exactly that). What came later doesn't change how a screen looks or reads. The checker ran the scripts on `86a9a64`.

There are 272 screens instead of 286, because the demo's screen for a forgotten password went with the demo (7 sizes, light and dark).

`alerts-flows.mjs` had a mistake of its own, which the checker found: on `86a9a64` it stopped in 5 of 6 runs after "Clear this device", because the setup came up over the button that it wanted to press next. The app is right to show it there. The check leaves the setup out now, as in its steps before (`ced97fd`), and the numbers are from the corrected check.

In Spanish the number of differences is chance: 5 in my run, 18 in the checker's. They are all on the two screens with a recovery key (`key` and `nokey`), which show a made-up username: a long one takes a line more. It happens on `704cf87` against itself too, and not every time.

The layout in Spanish and Indonesian has no approved record in the repository. So this records it on `704cf87` and compares the last version with that:

```bash
build 86a9a64 dev
for l in es id; do
  try 704cf87dev 86a9a64 "node scripts/capture-layout.mjs --lang $l --record"
  cp "$P/704cf87dev/scripts/layout-baseline.$l.json" "$P/86a9a64dev/scripts/"
  try 86a9a64dev 86a9a64 "node scripts/capture-layout.mjs --lang $l --compare"
done
```

## Bugs fixed in stage 3

Each row is one part of a check script, taken from `86a9a64` (one from `ced97fd`: see the note about the alerts check above). It fails on `704cf87`, the start of the stage, and passes on `86a9a64`. The numbers are checks, passed, failed. "Stops" means that the old build never gets to where the script goes on. Where a row names something that its failures don't show, it says "not shown"; `AUDIT.md` then says what was seen, and in which commit it was fixed. The failures themselves are in `../proof/check.log`.

| Item | Bug | On `704cf87` | On `86a9a64` | Command, with the commit in place of C |
|---|---|---|---|---|
| 1.13 | A language file that failed to load left the whole visit in English | 6, 4, 2 | 6, 6, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only language --server-log ../app-3000.log"` |
| 1.14 | A crash in any part took the whole screen away (it waits in vain for the message that takes the place of the crashed part. The failures before that are 1.15's) | stops, 6 fail | 26, 26, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only crash --server-log ../app-3000.log"` |
| 1.15 | When the app's code didn't arrive, the screen stayed empty for good (without JavaScript: in the row above) | stops, 15 fail | 71, 71, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only loading --server-log ../app-3000.log"` |
| 1.17, 1.18, 2.55, 5.17, 6.1, 6.7, 6.9, 6.18, 6.27, 7.19 | Lost focus and wrong names: the tab still said "Settings" after "Clear this device", the terms came and went without focus, a saved account was called anonymous at first, the profile menu jumped to the corner when a phone was turned, most lists weren't lists to VoiceOver, the keyboard's Back in Settings switched tabs, the lamp's pause button was already faded when it first appeared, and a finger that began to scroll on a row played its icon | 22, 6, 16 | 22, 22, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only focus --server-log ../app-3000.log"` |
| 2.61 | On phones and tablets a double press on "Cancel" above the map started a new report | stops, 1 fail | 39, 39, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only twice --server-log ../app-3000.log"` |
| 6.5 | After Remove or Delete in the setup, the line kept the place's name in the old language | 43, 41, 2 | 43, 43, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only places --server-log ../app-3000.log"` |
| 6.6 | The setup's last page said "Location: Off" while the location was being found | 8, 7, 1 | 8, 8, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only finish --server-log ../app-3000.log"` |
| 6.23 to 6.26, 6.29 | The setup's Alerts step: it couldn't be passed when alerts watched only the last-opened spot, lost focus when notifications were blocked, never said that alerts were off, counted its pages wrongly, and had two or three areas with one name | 46, 25, 21 | 48, 48, 0 | `try C 86a9a64 "node scripts/setup-flows.mjs --only alerts --server-log ../app-3000.log"` |
| 1.26 | The account's cookie could also travel over an unencrypted connection | 5, 2, 3 | 5, 5, 0 | `try C 86a9a64 "node scripts/recovery-flows.mjs --only https --server-log ../app-3000.log"` |
| 5.4, 5.10, 5.24, 5.27 | Log in and Forgot password left the replaced session on the server; a phone that was logged out by a reset elsewhere quietly got a new, empty account; a late sign-up could take the place of a log-in; a deleted account's emoji stayed | 9, 3, 6 | 12, 12, 0 | `try C 86a9a64 "node scripts/recovery-flows.mjs --only sessions --server-log ../app-3000.log"` |
| 5.6, 5.7 | After an error, focus didn't go to the field with the mistake, and buttons that switched off lost it | 5, 3, 2 | 5, 5, 0 | `try C 86a9a64 "node scripts/recovery-flows.mjs --only focus --server-log ../app-3000.log"` |
| 5.9, 5.24 | When the answer to a reset, save, new key or deletion got lost, the person was told that it had failed | 11, 6, 5 | 13, 13, 0 | `try C 86a9a64 "node scripts/recovery-flows.mjs --only lost --server-log ../app-3000.log"` |
| 5.11, 5.12, 5.14, 5.28 | Wrong words: "still being set up" for good, "log back in" to a person without an account, "Something went wrong" without a connection, and a recovery key that nobody had | 8, 4, 4 | 8, 8, 0 | `try C 86a9a64 "node scripts/recovery-flows.mjs --only words --server-log ../app-3000.log"` |
| 5.15, 5.16 | The security check pushed the buttons down, was too wide for small phones, and left the forms off for good when it hung | 7, 2, 5 | 8, 8, 0 | `try Ckey 86a9a64 "node scripts/recovery-flows.mjs --only security --server-log ../app-3000.log"` |
| 2.19, 4.7, 4.8 | Every failed action was called "Too many tries"; on a connection that hangs the report form couldn't be left; and nobody heard how a report ended whose form was closed. (Not shown: "Too many tries", and that nobody heard it) | stops, 4 fail | 38, 38, 0 | `try C 86a9a64 "node scripts/photo-flows.mjs --only slow"` |
| 2.47, 4.7, 4.17, 4.18, 4.23, 4.24 | When the answer got lost, a report could be posted twice; the sightings were read without an order; a failed photo stayed failed; a vote went on after its card was closed; a tap on a nearby sighting threw the report away; Details could go to the browser's online spellcheck | 30, 8, 22 | 30, 30, 0 | `try C 86a9a64 "node scripts/photo-flows.mjs --only lost"` |
| 4.12 to 4.15, 4.27, 4.32 | The report form: lost focus and progress words while posting, "Preparing photo…" that screen readers never said, an unreadable count posted as "Not sure", a message that stayed after Cancel, a message about a refused photo out of sight, and a message said only once | 39, 9, 30 | 39, 39, 0 | `try C 86a9a64 "node scripts/photo-flows.mjs --only form"` |
| 4.16 | After a refused photo the next ones were still uploaded | 5, 4, 1 | 5, 5, 0 | `try C 86a9a64 "node scripts/photo-flows.mjs --only refused"` |
| 7.6, 7.7 | The last-opened spot was watched although location was refused, and didn't move when ICEPik came back | 31, 27, 4 | 31, 31, 0 | `alone C 86a9a64 "node scripts/alerts-flows.mjs --only sync"` |
| 7.11, 7.12, 7.13, 7.25 | After a change of the server's key, or with a damaged copy in the browser's database, phones said "Alerts are on" and got none; notifications blocked while ICEPik was open went unnoticed, and a subscription dropped by the browser was called blocked | 27, 20, 7 | 27, 27, 0 | `alone C 86a9a64 "node scripts/alerts-flows.mjs --only stop"` |
| 7.15 | "Turning on…" had no end on a connection that hangs | 23, 19, 4 | 23, 23, 0 | `alone C 86a9a64 "node scripts/alerts-flows.mjs --only enable"` |
| 7.31 | "Clear this device" around the moment alerts are turned on, or without a connection: they could stay on (not shown: the moment alerts are turned on) | 13, 12, 1 | 13, 13, 0 | `alone C ced97fd "node scripts/alerts-flows.mjs --only teardown"` |
| 6.22, 7.4, 7.14 | Alerts turned off couldn't be turned on again before leaving the screen; the screen looked only once whether alerts are possible; focus was lost after three buttons | 51, 42, 9 | 51, 51, 0 | `alone C 86a9a64 "node scripts/alerts-flows.mjs --only screen"` |
| 8.3 to 8.5, 8.7 to 8.10 | Styles: selected text dark on blue in light mode, a search box without a sign of focus in high contrast, "Remove this photo" white on light grey while pressed, a cover that springs with less motion asked for, a hint of 14 px on phones, two dialogs still see-through with less transparency, and hover colours that stayed after a tap | 20, 8, 12 | 20, 20, 0 | `try C 86a9a64 "node scripts/style-flows.mjs"` |
| 4.33, 9.1, 9.4, 9.5, 9.7, 9.10 | The database: photos and votes sent updates that changed nothing to every open map; photos of a Disputed report stayed until the report expired; the files never gave the app the right to read the tables; removing a house number also removed the number of a numbered street; two votes at the same moment could make one fail. (Not shown: 9.10, parts that nothing calls) | 26, 13, 13 | 26, 26, 0 (on `76b6248`) | `alone C 76b6248 "node scripts/demo-sql-check.mjs"` |
| 9.6, 9.12 | Details given to the owner | in the row above | in the row above | the same |

Fixed or changed in stage 3 without a check of their own, or without one that this file can run: 3.11 (a time limit for the address search: against a stand-in that never answers, nothing came after 25 seconds before, and an answer after 10 now), 1.19 (the headings of the terms), 6.28, 7.18 and 7.16 (texts and pictures), 8.6 and 8.11 to 8.15 (leftovers in the styles), 9.3 (the order of the database's files, in `docs/database-handoff.md`), and 10.2 to 10.4 (accessibility, see the checks above). Tidying that nobody should notice: 1.23 to 1.25, 5.18 to 5.23, 6.11 to 6.16, 7.22 to 7.24, 7.26, 9.11, and the demo, which is deleted.

Not in the table, because stage 3 caused them itself and fixed them before its end. The commit is the one just before the fix:

- After "You were logged out", Settings opened at Log in every time, and Back led to the wrong section (5.10). `try 01c5ed6 86a9a64 "node scripts/recovery-flows.mjs --only sessions --server-log ../app-3000.log"` fails 3 checks.
- A new report was taken for a lost one, or a lost one was posted twice, in two rare orders of presses (4.7). `try 0691077 86a9a64 "node scripts/photo-flows.mjs --only lost"` fails 6 checks: one about the second pin, and five about messages that ICEPik only has since then.
- A very faint line across the lamp behind Log in, on phones with 2.625 pixels to a point and on Windows at 125 percent (8.2). `try 5a1ef64 86a9a64 "node scripts/style-flows.mjs"` fails 2 checks.

## Bugs fixed in stage 2

Each row is one part of a check script, taken from `d572e19`, the end of stage 2. It fails on `2e7cdc9`, the start of the stage, and passes on `d572e19`. One row is different, and says so. The numbers are checks, passed, failed. "Stops" means that the old build never gets to where the script goes on, so the rest of the part didn't run on it. Where a row names something that its failures don't show, it says "not shown". The failures themselves are in `../proof/check.log`.

| Item | Bug | On `2e7cdc9` | On `d572e19` | Command, with the commit in place of C |
|---|---|---|---|---|
| 1.34 to 1.38 | After "Try again": it could wait for ever, showed the sightings from when the app was opened, and left the keyboard's focus on nothing. Not shown: 1.37 and 1.38 (what the map downloads first). Their checks are in this part too, but the old build stops at the first of them | stops, 5 fail | 42, 42, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only loading"` |
| 2.52 | The tab's title said "ICEPik" while the setup was open | 15, 14, 1 | 15, 15, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only first"` |
| 6.19 | "Open setup" did nothing while a spot was being chosen, and covered it later. One of the 6 is 1.22: on a phone, Settings downloaded a logo that nobody sees | 16, 10, 6 | 16, 16, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only settings"` |
| 2.12, 2.13, 2.14, 6.4 | The setup went on waiting for a position it had, the first flight took an open card's pin away, and the locate button never asked again | 25, 17, 8 | 25, 25, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only position"` |
| 2.15, 2.16 | A message closed while it was being read, and "Connection lost" stayed after the connection was back | 12, 9, 3 | 12, 12, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only messages"` |
| 2.17 | Late search results replaced the Reports list on phones | 10, 7, 3 | 10, 10, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only map"` |
| 2.5 to 2.8 | Late answers: a failed reload forgot which reports were yours, a slow one undid a vote, an old one replaced a newer one, and a vote's answer closed whichever card was open | 13, 3, 10 | 13, 13, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only late"` |
| 2.9, 2.10 | A group's card vanished when one sighting was left, and closing it lost the keyboard's focus. Not shown: that it lost the list's place, which could not be made to happen in Chrome | 8, 4, 4 | 8, 8, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only cards"` |
| 2.57 | A double press on a button that opens something, or on "Use this spot" and "Set on map", counted twice: it undid itself, or saved the place without asking. Not shown: that "Use this spot" posted the report. The old build loses the form before that check, so it has one check less. The checker made it happen with a changed copy of the script | 29, 17, 12 | 30, 30, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only twice"` |
| 2.58 | Presses on the map while a dialog was on its way | 22, 19, 3 | 22, 22, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only waiting"` |
| 2.22, 3.1, 3.2, 3.15 to 3.18 | The opening view never grouped pins; every change drew all pins anew and took the keyboard's focus; pins ended up under the panel; the map had no name. Not shown: 3.3 (Enter on a circle lost the focus) and 3.21 (Enter on a pin did nothing after a drag). Their checks fail here too, but only because this build has no circle at the start and replaces its pins. The checker made both happen with a changed copy of the script | 19, 4, 15 | 19, 19, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only pins"` |
| 3.13, 3.14 | The map flew although less motion was asked for, and showed Guam without its pins. These are 5 of the 9. The other 4 press a circle that this build doesn't have | 16, 7, 9 | 16, 16, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only moves"` |
| 3.1 | Pins grouped for the wrong zoom after a sighting came during a pinch. Stage 2 caused it itself, so stage 1 passes; `bf27b7c` fails one check | 17, 17, 0 | 17, 17, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only gestures"` |
| 3.22 | Opened in a background tab, the map kept its simple pictures. One of the 3 is 2.25: typing a place's name drew all places anew at every letter | 5, 2, 3 | 5, 5, 0 | `try C d572e19 "node scripts/setup-flows.mjs --only drawing"` |
| 5.1, 6.20 | Closing Settings, or Back, while a recovery key was being made lost the key | 10, 1, 9 | 13, 13, 0 | `try C d572e19 "node scripts/recovery-flows.mjs --only closing"` |
| 5.8 | A log-in that ended late closed whatever dialog was open by then | 8, 2, 6 | 8, 8, 0 | `try C d572e19 "node scripts/recovery-flows.mjs --only late"` |
| 5.2, 5.3, 5.30, 5.31 | "Clear this device" showed the terms while the account could still be signed in on the device (5.2), and left two of its cookies (5.3). For 5.30 and 5.31 see `AUDIT.md` | 17, 7, 10 | 17, 17, 0 | `try C d572e19 "node scripts/recovery-flows.mjs --only clear"` |
| 2.18 | One failed request hid the photos for the whole visit. The check shows that the request is gone. Not shown: that the photos were hidden, which the checker saw with a changed copy of the script | 7, 6, 1 | 7, 7, 0 | `try C d572e19 "node scripts/photo-flows.mjs --only anonymous"` |
| 2.45, 4.5 | Your own report was announced, and shown, as somebody else's | 8, 5, 3 | 8, 8, 0 | `try C d572e19 "node scripts/photo-flows.mjs --only live"` |
| 4.4 | "Move pin" and the nearby reports still worked while a report was being posted | 9, 5, 4 | 9, 9, 0 | `try C d572e19 "node scripts/photo-flows.mjs --only posting"` |
| 4.6 (step 1), 4.9, 4.30 | Back closed a card together with its photo; photos went on loading after the card was closed; a notice under an open photo was never seen | 17, 6, 11 | 17, 17, 0 | `try C d572e19 "node scripts/photo-flows.mjs --only card"` |
| 2.1 | A tapped alert said its sighting was gone when ICEPik had been asleep | 11, 6, 5 | 11, 11, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only asleep"` |
| 2.2 | A tapped alert opened its card behind an open dialog | 16, 7, 9 | 16, 16, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only busy"` |
| 7.2 | A place changed during "Turning on…" never reached the server | 19, 17, 2 | 19, 19, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only enable"` |
| 7.1, 7.3 | Alerts kept coming after ICEPik was closed while turning them on; a new address wasn't sent | 20, 18, 2 | 20, 20, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only stop"` |
| 7.5, 7.28 | The last-opened option came back by itself; "Alerts are on" without any | stops, 2 fail, in most runs; else 42, 39, 3 | 42, 42, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only screen"` |
| 7.27, 5.2 | "Clear this device" while alerts were being turned on: afterwards alerts were on again, with the places on the phone and an entry on the server | stops, 2 fail | 12, 12, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only teardown"` |
| 7.9 | One failed question to the database, and nobody was alerted | 10, 7, 3 | 10, 10, 0 | `alone C d572e19 "node scripts/alerts-flows.mjs --only sender"` |

Not in the table, because stage 2 caused them itself and fixed them before its end. The commits here are the ones just before each fix:

- A message that came after another one was closed stayed for ever (2.59, caused by 2.15). `try bf27b7c d572e19 "node scripts/setup-flows.mjs --only messages"` fails 1 check.
- A circle pressed during the flight to the person's city took the map to a place without sightings (3.1). `try 12a9900 d572e19 "node scripts/setup-flows.mjs --only moves"` fails 4 checks.
- Live updates started with the old account's token after "Clear this device" (5.2). `try 0dd6cab d572e19 "node scripts/recovery-flows.mjs --only clear"` fails 2 checks.

## Bugs fixed in stage 1

Each check fails on the first commit and passes on the second. The numbers are checks, passed, failed. The first row holds several items, and its text says which of them the failures show.

| Item | Bug | Fails on | Passes on | Command, with the commit in place of C |
|---|---|---|---|---|
| 4.1 to 4.3, 4.26, 4.31, 4.34 to 4.38, 4.42, 4.43 | The photo covers (pull request 38, before stage 1): covers could be lost, and photos could open or close unseen. Its commits were squashed, so this shows them together. The 14 failures are 4.1, 4.2, 4.36 and 4.42. Then the old build stops the script, so the checks for the other items never run on it. That those failed before their fix is written in `AUDIT.md`, but not shown here | `0b2af95`: stops, 14 fail | `c328fd0`: 141, 141, 0 | `try C c328fd0 "node scripts/photo-flows.mjs"` |
| 4.44 | A double tap on a photo's tile covered the photo, or added a cover | `240daf5`: 25, 22, 3 | `c802b40`: 25, 25, 0 | `try C 5e07bac "node scripts/photo-flows.mjs --only twice"` |
| 9.2 | The demo's SQL file couldn't run after the schema | `0b2af95`: 7, 2, 5 | `08d4609`: 7, 7, 0 | `alone C 08d4609 "node scripts/demo-sql-check.mjs"` |
| 1.20 | A page fetched ahead of time came without its protective headers | `3b7f531`: 16, 15, 1 | `a779943`: 16, 16, 0 | `alone C a779943 "node scripts/alerts-flows.mjs --only headers"` |
| 3.10 | After the area's outline failed to load once, no pin asked for it again, and the form didn't open: the Next.js update fixed it | `08d4609`: 5, 3, 2 | `f217439`: 5, 4, 1, and the 1 is the next row | `try C 4046b11 "node scripts/setup-flows.mjs --only outline"` |
| 3.10 | ...and the map's next move didn't ask for it either | `a779943`: 5, 4, 1 | `2ba2997`: 5, 5, 0 | the same |
| 2.4 | A position found before the map had started was forgotten | `2ba2997`: 5, 4, 1 | `4c0e815`: 5, 5, 0 | `try C 4c0e815 "node scripts/setup-flows.mjs --only loading"` |
| 1.11 | A change of language built the map again, closed the open dialog and lost what was typed in the search | `4c0e815`: 4, 2, 2 | `a17e612`: 4, 4, 0 | `try Cdev a17e612 "node scripts/setup-flows.mjs --only language"` |
| 2.3 | When the map's code didn't arrive, the list went on saying "Loading sightings…" (watched for 10 seconds, on a computer) | `a17e612`: 9, 5, 4 | `746ac2f`: 9, 9, 0 | `try C 746ac2f "node scripts/setup-flows.mjs --only loading"` |
| 1.10 | While the sign-in service was down, the page waited for it: about 26 seconds to the first pin (in `../proof/check.log`). On the second commit "the person still has their account" can fail by chance, because of the stand-in: see 5.29 below | `dff9f66`: 11, 4, 7 | `4a63146`: 11, 11, 0 | `try C 4a63146 "node scripts/recovery-flows.mjs --only outage"` |
| 1.27 | When Supabase answered "too many requests" to the renewal of a session, the person lost their account | `914ad74`: 20, 17, 3 | `599caaf`: 20, 20, 0 | `try C 5681421 "node scripts/recovery-flows.mjs --only outage"` |
| 1.29 | ...and after most other refusals that say nothing about the session | `86b6685`: 41, 35, 6 | `43e2504`: 41, 41, 0 | `try C fd76638 "node scripts/recovery-flows.mjs --only outage"` |
| 1.32 | "Try again" without a connection ended on the browser's error page | `8e0d159`: 26, 24, 2 | `175ab58`: 26, 26, 0 | `try C 175ab58 "node scripts/setup-flows.mjs --only loading"` |
| 1.33 | The browser's toolbar lost its colour when a tool changed the terms early | `43e2504`: 21, 20, 1 | `8e0d159`: 21, 21, 0 | `try C 8e0d159 "node scripts/setup-flows.mjs --only theme"` |
| 2.49 | "Submit a report" pressed before the account could be read gave no sign, then started by itself (my change) | `e5751e9`: stops, 2 fail | `d2a940c`: 31, 31, 0 | `try C d2a940c "node scripts/setup-flows.mjs --only loading"` |
| 2.50 | A dialog whose code came late opened over what the person went on to do (my change) | `d2a940c`: 36, 32, 4 | `1851c13`: 36, 36, 0 | `try C 1851c13 "node scripts/setup-flows.mjs --only loading"` |
| 2.50 | ...also after Ctrl+K or Back, and a double click opened nothing | `1851c13`: 39, 36, 3 | `acbcbcb`: 39, 39, 0 | `try C acbcbcb "node scripts/setup-flows.mjs --only loading"` |
| 2.50 | ...and a double press opened a sighting or started a report on the map below | `77f477d`: 19, 17, 2 | `4046b11`: 19, 19, 0 | `try C 4046b11 "node scripts/setup-flows.mjs --only waiting"` |
| 2.54 | After a short loss of connection at the start, live updates came back late while the list looked live (my change) | `acbcbcb`: 18, 16, 2 | `77f477d`: 18, 18, 0 | `try C e7fa919 "node scripts/setup-flows.mjs --only waiting"` |

5.29 was a fault of the stand-in, not of the app: it ended accounts that Supabase keeps. The same check on the same build, with the old stand-in (2 or 3 of 20 fail: it depends on which of two requests comes first) and with the new one (20, 20, 0):

```bash
STANDIN=b4ca377 try 175ab58 5681421 "node scripts/recovery-flows.mjs --only outage"
try 175ab58 5681421 "node scripts/recovery-flows.mjs --only outage"
```

10.1 has no check of its own. `npm audit` asks npm's servers which published security reports name the packages in use, so its numbers grow with time. On 25 December 2026 it named 38 for Next.js 16.2.4 itself, 5 of them critical, and none for 16.5.3. What is left is two small build tools (`baseline-browser-mapping`, `source-map-js`). The command prints how many reports name Next.js, then which packages are left.

```bash
install 08d4609; install f217439
for c in 08d4609 f217439; do (cd "$P/$c" && npm audit --omit=dev --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=JSON.parse(s).vulnerabilities,r=(v.next?.via??[]).filter(x=>x.url);console.log("Next.js:",r.length,"reports,",r.filter(x=>x.severity=="critical").length,"critical; packages:",Object.keys(v).join(" "))})'); done
```

## The largest files

The eight longest, in lines:

| `0b2af95` | `fd76638` | `d572e19` | `86a9a64` |
|---|---|---|---|
| 8,075 `app/globals.css` | 7,075 `app/globals.css` | 7,075 `app/globals.css` | 5,026 `scripts/setup-flows.mjs` |
| 2,839 `app/_components/map-app.tsx` | 2,957 `app/_components/map-app.tsx` | 3,781 `scripts/setup-flows.mjs` | 2,626 `scripts/photo-flows.mjs` |
| 1,378 `scripts/alerts-flows.mjs` | 1,629 `scripts/setup-flows.mjs` | 1,865 `scripts/alerts-flows.mjs` | 2,120 `scripts/alerts-flows.mjs` |
| 1,321 `app/_components/settings-dialog.tsx` | 1,551 `scripts/photo-flows.mjs` | 1,835 `scripts/photo-flows.mjs` | 2,030 `app/globals.css` |
| 997 `scripts/setup-flows.mjs` | 1,385 `scripts/alerts-flows.mjs` | 1,388 `app/_components/map-app.tsx` | 1,657 `scripts/recovery-flows.mjs` |
| 969 `scripts/lib/app-states.mjs` | 1,321 `app/_components/settings-dialog.tsx` | 1,363 `app/_components/settings-dialog.tsx` | 1,476 `app/_components/map-app.tsx` |
| 959 `scripts/photo-flows.mjs` | 1,094 `app/base.css` | 1,227 `scripts/recovery-flows.mjs` | 1,471 `app/styles/phones.css` |
| 937 `app/_components/setup-screen.tsx` | 976 `scripts/lib/app-states.mjs` | 1,129 `app/base.css` | 1,176 `app/base.css` |

What left `map-app.tsx` in stage 2, and where it is now, is in `AUDIT.md` ("Where the code is now"). In stage 3 the styles were cut into files (8.14), `settings-dialog.tsx` was cut too, and the check scripts grew.

```bash
largest 0b2af95
largest fd76638
largest d572e19
largest 86a9a64
```

## What went badly in stage 3

Most of this is history, so no command shows it. Where one does, it is named above.

- **Goals still missed:** `blocked`, `move`, `card` and `settings`, see "Speed". Stage 3 had no item for them.
- **Bugs that these changes caused and that are fixed.** The reviews found: two pins, or none, after reports whose answer got lost (4.7, three rounds of repairs, and three more for the messages that say how such a report ended); seven seconds of waiting at each press without a connection; a missing logo that brought up "Couldn't load"; an error message carried from one dialog to the next (all 1.14, 1.15); two mistakes after "You were logged out" (5.10); and the line across the lamp (8.2). `main` never had any of them.
- **My first repair of that line didn't work, and my check passed anyway**, because it looked at too few rows of pixels. The reviewer's script showed it. The check looks at more now.
- **10.2 is only done for English.** In Spanish and Indonesian the profile menu is taller, so on a phone of 360x667 in light mode, over a black map, the links of the map's credit read at 4.17 to 1 instead of 4.5 (3.1 before). Light mode's map is light, so it was left.
- **Really rare problems that stay** are listed in `AUDIT.md`: "Part 2", "Part 3" and "Part 4 of stage 3".
- **The photo script stopped when it ran in one go,** though each of its parts passed alone. After the part "twice" it pressed a photo 0.47 seconds after the form came back, and ICEPik takes that for a double press. I first blamed a busy computer, wrongly. The check waits now, as the others do.
- **One check fails now and then on a busy computer:** the double tap on a photo's tile (4.44, `photo-flows.mjs --only twice`). It failed once in about ten runs, and passed three times out of three when repeated.
- **The database's changes were tried on Postgres on this machine, not on Supabase, before the owner ran them.** They ran on the real project. The demo's project was left out, because the demo is deleted.

## What went badly in stage 2

Most of this is history, so no command shows it. Where one does, it is named above.

- **The first pin meets its target only just.** The build before it, `01b2b52`, was a tie with it (2.44, 2.52, 2.50 and 2.40 s). Only the later font brought it under 2.5 s in every sitting, and that is a change people can see. See "The first pin".
- **Goals missed.** (Numbers of my sitting; the checker's are lower.) `blocked`: the main thread is still blocked for 1.3 seconds until the page is quiet (goal 0.3 s), with no proven difference to the start. The part of it before the first pin got shorter, from 0.78 to 0.48 s. `card`: opening a pin got much faster, but at 384 ms it is over the goal of 200. `settings`: a little over it (280 ms), with no proven difference to the start. `move`: 252 ms, over the goal and higher than at the start. In Chrome's own record no difference was found, see the text below the speed table.
- **Bugs that these changes caused and that are fixed.** The reviews found these: pins grouped for the wrong zoom after a drag stops a flight, or when a sighting comes during a pinch, and a circle that led to an empty map when it was pressed during that flight (all 3.1), a message that stayed after another one was closed (2.59), the old account's token at the start of the next person's live updates (5.2), and a part of 5.31. My own checks found two: 5.2 and 7.27 worked alone, but together they left the alerts' entry on the server, and the first version of 3.14 moved the map a little at ordinary moves. `main` never had any of them.
- **Problems that these changes caused and that are still there.** All are really rare, so by the owner's rule they are written down in `AUDIT.md` and not fixed: a database answer that isn't a list takes the page down (1.39); with two tabs open, one doesn't ask for the location (1.41); two fingers that rest on the map during the first flight leave the pins in one circle (3.23); "Alerts are on" without any (7.30); on a connection that hangs, "Clear this device" can leave the alerts' entry on the server (7.31, to be fixed in stage 3); far to the west, Hawaii, American Samoa and the Aleutians can be in view without their pins, where it was Guam before (3.14); a circle pressed in the quarter second in which the map zooms to its deepest level does nothing, where it opened the list before (3.1); someone who has to agree to new terms, with nothing of ICEPik left in the browser, reads them in Arial for about a second on a slow connection, and the page for a wrong address downloads the font for nothing (1.9). One case of 5.31, a second tab that is just being loaded while the device is cleared, is older and also still there. The owner decided to leave it.
- **2.57 was only half right at first**: it held back the second press when something opened, not when it came back. A double press after "Move pin" could still post a report. The review found that, not my checks.
- **Changes left out, because they gave no gain that could be measured:** 2.28, 6.17 and 7.20. 1.8 was left out without measuring: that code arrives only after the first pins since stage 1. 2.20 can't happen, and 4.20 brings nothing in Safari's engine.
- **Checks that were wrong:** many pressed a button in the same moment something came up. They now wait half a second, because the app ignores such presses since 2.57.
- **The new opening view broke three of the translators' tools** (3.1), and the accessibility check saw almost no pins any more. The review found both; the owner allowed the change in `scripts/i18n/`.
- **Six of my checks could pass although the app was wrong.** The review showed it with copies of the app that were broken on purpose. They are stricter now, and four of them were tried on those copies.

## What went badly in stage 1

- **The first pin missed its target**, which was due at the end of stage 2. It came after 3.1 s instead of 2.5 s or less. Before the pin the phone asked for 416 KB, which alone take about 2.1 s on this connection.
- **Goals missed**, all left for stage 2: the main thread was still blocked for about 1.1 s (goal 0.3 s), and a key in the search, moving the map, opening a pin and opening Settings took longer than 200 ms. Stage 1 didn't make them faster.
- **The terms can be read after 0.6 s but accepted only after 2.1 s**, because "I agree" needs the code. Before, both came after 2.8 s.
- **`map-app.tsx` got longer**, not shorter: 2,839 lines before, 2,957 now. Waiting for code that comes later needs code of its own. The file is split in stage 2.
- **Bugs that these changes caused**, all found by the reviews and fixed before the stage ended: 2.49, 2.50, 2.54, 1.32, 1.33, and 1.28, which can't happen before a second language is on. The fix of 2.50 took three rounds: the first forgot Back, Ctrl+K and a double click, and the second got the double click only half right.
- **Side effects that stay**, all rare, as the owner decided: 1.31, 2.48, 2.51, 2.53 and 2.56. For stage 2: 1.34, 1.35, 1.36 and 2.58. Older, but longer or in more cases now: 1.30 (stays), 2.55 (stage 3) and 5.30 (stage 2, with 5.2).
- **Changes taken out again:** 1.9 (no longer asking for the font ahead of the code) showed no clear gain in stage 1. Stage 2 does it for people who come back. The first fix of 2.4 wasn't needed any more once the map started together with its screen; its check stays.
- **Checks that were wrong:** the stand-in for Supabase lost accounts that the real one keeps, so a check failed by chance (5.29). The new check for 3.10 tried only half of the fix, the one for 4.44 never touched the photo itself, and the one for "nothing is sent before I agree" missed a connection opened by the very first script. The stand-in refused sessions only in an older format of Supabase, no check covered a server action that renews a session itself, and one theme check could fail on a busy machine. All are corrected.

## Stage 2: the speed table of its end

The middle of 7 runs, and the range. "Faster" means that the two ranges don't overlap. "Not slower" means at most 5 percent or 50 ms more, whichever is larger. Both builds were measured in the same sitting, taking turns, at a slowdown of 5.5 found by calibration: at that slowdown the first pin of `0b2af95` comes after about 3,700 ms, as the brief says. Every run is in `docs/speed/stage-2-final/`: mine in `mine.json` (`move-shown` in `mine-drag.json`), the checker's in `checker.json` (`checker-drag.json`), at a slowdown of 5.2. "Stage 1" is the middle of that stage's own sitting (the table is further down), so compare it only roughly. The build before the later font (1.9), `01b2b52`, was measured too, by me and by checkers: `docs/speed/stage-2.json`, `stage-2-taps.json`, `stage-2-drag.json` and `stage-2-checkers/`.

```bash
NEW=d572e19 speed --calibrate --runs 7
```

This takes about 17 minutes, and nothing else may run meanwhile. The number before `true` in its line `ran` is the slowdown it found. It ends with 1 as long as a goal is missed. Every run is in `../proof/speed.json`, until the next `speed` writes over it. The commands further down need that number in place of `<n>`: it fits only one computer at one hour. Calibrating is loose, because 100 ms more or less are accepted: 3.9, 4.6, 5.15, 5.3 and 5.5 all came out of it. So the times for tapping and `blocked` are only good to 20 to 40 percent from one sitting to the next, and `move` can be off by half. Compare the two builds of one sitting, not one build with a number from another.

| Name | What | `0b2af95` | Stage 1 | `d572e19` |  | The checker | Target |
|---|---|---|---|---|---|---|---|
| `pin` | First pin, returning person, empty cache | 3787 (3723 to 3847) ms | 3095 | 2461 (2354 to 2564) ms | faster | 3684 → 2365 (2336 to 2415) ms | 2500: met, see below |
| `terms` | The terms and "I agree" are painted | 2831 (2754 to 2872) ms | 638 | 661 (628 to 671) ms | faster | 2746 → 630 ms | 1500: met |
| `kb` | Every file asked for until then and until "I agree" reacts | 575.5 KB | 238.9 | 239.9 KB | smaller | 575.5 → 239.9 KB | 275: met |
| `js` | Scripts among `kb` | 316.0 KB | 151.4 | 152.3 KB | smaller | 316.0 → 152.3 KB | 185: met |
| `reacts` | "I agree" reacts to a tap | 2853 (2787 to 2926) ms | 2114 | 2282 (2027 to 2336) ms | faster | 2780 → 2010 ms | not slower: met |
| `agree` | From "I agree", tapped at once, to the first pin | 1288 (1165 to 1383) ms | 1151 | 1027 (953 to 1209) ms | no proven difference | 1205 → 975 ms, faster | not slower: met |
| `agree-read` | ...tapped after 5 seconds of reading | 1041 (951 to 1140) ms | 1076 | 836 (565 to 992) ms | no proven difference | 949 → 830 ms, faster | not slower: met |
| `blocked` | Main thread blocked until the page is quiet, returning person, empty cache | 1305 (1105 to 1543) ms | 1086 | 1309 (1008 to 1652) ms | no proven difference | 1011 → 1005 ms | 300: missed |
| `blockedToPin` | ...the part of it before the first pin (not printed, only in `speed.json`) | 775 (655 to 912) ms | not compared | 475 (384 to 596) ms | faster | 609 → 373 ms | |
| `key` | A key in the search | 256 (200 to 312) ms | 312 | 64 (48 to 64) ms | faster | 216 → 48 ms | 200: met |
| `move` | Moving the map with 200 pins | 220 (187 to 325) ms | 223 | 252 (175 to 415) ms | no proven difference | 203 → 264 ms | 200: missed |
| `move-shown` | ...the same, as Chrome itself records it. Two sittings of its own (`--only drag`) | 162 (147 to 177) ms | not measured | 162 (152 to 191) ms | no proven difference | 140 → 136 ms |  |
| `card` | Opening a pin | 560 (520 to 672) ms | 568 | 384 (328 to 448) ms | faster | 472 → 320 ms | 200: missed |
| `settings` | Opening Settings | 296 (256 to 400) ms | 272 | 280 (240 to 288) ms | no proven difference | 248 → 224 ms | 200: missed |
| `form` | Opening the report form | 144 (128 to 160) ms | 144 | 144 (136 to 160) ms | no proven difference | 136 → 128 ms | 200: met |
| `menu` | Opening the profile menu | 144 (128 to 168) ms | 136 | 136 (128 to 152) ms | no proven difference | 120 → 112 ms | 200: met |
| `later` | Downloaded in the background after `kb`, before the tap on "I agree" | 0.0 KB | 128.6 | 128.4 KB (0 in one run, where the tap came first) | more, on purpose (1.2) | 0 → 128.4 KB |  |
| `pin-kb` | Asked for before the first pin, returning person, empty cache | 987.4 KB | 415.9 | 408.6 KB | smaller | 987.4 → 408.5 KB |  |
| `pin-cached` | First pin, full cache | 2782 (2443 to 3450) ms | 1637 | 1495 (1295 to 1770) ms | faster | 2398 → 1232 ms |  |

What the checker's numbers and more runs say about this table:

- All sizes agree to 0.1 KB, and `terms`, `reacts`, `key`, `card`, `pin` and `pin-cached` are clearly faster in both sittings.
- `agree` and `agree-read`: the middle is 12 to 20 percent lower in both. The ranges are apart in the checker's sitting and overlap in mine, so "faster" isn't proven. "Not slower" holds in both.
- `card`: 31 and 32 percent lower. It is still over its target.
- `settings`: no proven difference in any sitting.
- `move` is the slowest single picture of a drag, so it jumps around. In both sittings of the table the **new** build is the slower one (252 against 220, and 264 against 203 ms), as in the six sittings with `01b2b52`: there, once by 5 ms (14 runs each) and else by 52 to 189. The ranges overlap every time. By this way of measuring, which is the brief's, the goal is missed, and it may have become slower.
- `move-shown` was added because of that. The script ends `move` with a signal in the page, and while a finger moves, Chrome puts that signal behind the pictures. `--only drag` reads from Chrome's own record how long each move takes from the finger to the screen. In that no difference was found: the worst move of a drag took 162 ms before and 162 now in my sitting, and 140 and 136 in the checker's. The middle move took 78 and 79 ms in mine, and 69 and 69 in the checker's. Why `move` comes out higher is not shown.

```bash
NEW=d572e19 speed --only taps --runs 14 --cpu <n>
NEW=d572e19 speed --only drag --runs 7 --cpu <n>
```

The first of these takes about 14 minutes, the second about 6.

### The first pin at the end of stage 2

The target: 2,500 ms or less. Calibrated sittings, 7 runs each, in the order they were made:

| Sitting | `0b2af95` | `d572e19` | Runs at or under 2,500 |
|---|---|---|---|
| Mine, the first (`docs/speed/stage-2-final/mine-drifted.json`). The computer got slower in the last two of the 7 runs: `0b2af95` took 3,864 and 4,061 ms in them | 3728 ms | 2396 (2393 to 2925) ms | 6 of 7 |
| Mine, the second (`mine.json`) | 3787 ms | 2461 (2354 to 2564) ms | 5 of 7 |
| The checker (`checker.json`) | 3684 ms | 2365 (2336 to 2415) ms | 7 of 7 |
| The checker, calibrated anew (`checker-pin-1.json`) | 3681 ms | 2367 (2333 to 2405) ms | 7 of 7 |
| The checker, calibrated anew (`checker-pin-2.json`) | 3678 ms | 2338 (2310 to 2396) ms | 7 of 7 |

So the middle of every sitting is under the target, by 40 to 160 ms, and 32 of the 35 runs are. The three others came while the computer was slower: one in the last two runs of my first sitting, two in my second, where the old build took 3,787 ms instead of 3,700. The new build is about 1.3 seconds faster every time. On a phone or a connection a little slower than the brief's, the pin comes after 2.5 seconds.

Without the later font (`01b2b52`), the same command gave 2,438, 2,523, 2,503 and 2,404 ms on the same day, and 19 of 28 runs at or under the target. The two builds in turns, 12 runs each: 2,480 to 2,406 ms in my sitting, and 2,449 to 2,398 in the checker's. The ranges overlap both times.

```bash
NEW=d572e19 speed --calibrate --runs 7 --only return
```

**What stands in the way.** (The sizes are in `speed.json`, under `files`. No command here prints the times. The checker made a list of its own and got the same.) 308 KB have to arrive before the pin, and the last of them comes after about 2.0 of the 2.4 seconds. 119 KB of them are React and Next.js, 41 are Leaflet and the map drawn with it, 29 the styles, 22 the texts and 14 the page itself. The rest is ICEPik's own code and the sightings. (`pin-kb` also counts the font, 33 KB, and 69 KB of the account's code. Both are asked for just before the pin and arrive after it.) After the last file, starting Leaflet and drawing the screen take another 0.3 to 0.35 seconds.

**What was tried at the end of stage 2.** Only the first one is in. Scratch builds, 8 to 12 runs each, taking turns with `01b2b52`, at a slowdown of 4.5. No command here shows them. No range is apart from the other, so none of it is proven. The first pin, in ms:

| Tried | `01b2b52` | With it |  |
|---|---|---|---|
| The font only when the first text needs it, for people who come back (1.9). Done | 2429, 2514, 2383 and, the finished one, 2480 | 2350, 2406, 2330 and 2406 | 50 to 110 ms sooner each time. On a slow connection with an empty cache, the letters beside the pins are in Arial for 0.7 to 0.8 seconds; the owner said yes to that |
| The font after the map's files, before the first text | 2514 and 2383 | 2492 and 2376 | no gain |
| The map's files in another order, or with other priorities | 2434 | 2428, 2449 and 2462 | no gain |
| Leaflet only when most of the other files are here | 2372 | 2392 and 2450 | no gain |
| Less work for the processor before the pin: one measurement of the page less, the account's code later | 2429 | 2433 | no gain |

Items 1.42 to 1.47, which together made it 184 ms faster, and three more tries are in `AUDIT.md`, under 1.47.

## Stage 1: the speed table of its end

The middle of 7 runs, and the range. "Faster" means that the two ranges don't overlap. Both builds were measured in the same sitting, taking turns, at a slowdown of 3.65 found by calibration. Every run is in `docs/speed/stage-1.json`.

| Name | What | `0b2af95` | `fd76638` |  | The checker | Target |
|---|---|---|---|---|---|---|
| `terms` | The terms and "I agree" are painted | 2783 (2747 to 2866) ms | 638 (628 to 682) ms | faster | 2757 → 611 ms | 1500: met |
| `kb` | Every file asked for until then and until "I agree" reacts | 575.5 KB | 238.9 KB | smaller | 575.5 → 238.9 KB | 275: met |
| `pin` | First pin, returning person, empty cache | 3720 (3604 to 3790) ms | 3095 (3056 to 3218) ms | faster | 3658 → 3047 ms | **2500: missed**, due at the end of stage 2 |
| `reacts` | "I agree" reacts to a tap | 2829 (2785 to 2908) ms | 2114 (2023 to 2158) ms | faster | 2804 → 1976 ms | not slower: met |
| `agree` | From "I agree", tapped at once, to the first pin | 1290 (1246 to 1373) ms | 1151 (1106 to 1213) ms | faster | 1230 → 1150 ms | not slower: met |
| `agree-read` | ...tapped after 5 seconds of reading | 1038 (942 to 1112) ms | 1076 (847 to 1127) ms | no proven difference | 910 → 981 ms | not slower: met |
| `js` | Scripts among `kb` | 316.0 KB | 151.4 KB | smaller | 316.0 → 151.3 KB | 185: met |
| `blocked` | Main thread blocked, returning person, empty cache | 1138 (961 to 1264) ms | 1086 (982 to 1353) ms | no proven difference | 1018 → 1071 ms | 300: missed |
| `key` | A key in the search | 304 (256 to 328) ms | 312 (280 to 352) ms | no proven difference | 240 → 256 ms | 200: missed |
| `move` | Moving the map with 200 pins | 217 (193 to 328) ms | 223 (193 to 281) ms | no proven difference | 194 → 199 ms | 200: missed |
| `card` | Opening a pin | 520 (480 to 672) ms | 568 (528 to 624) ms | no proven difference | 512 → 480 ms | 200: missed |
| `settings` | Opening Settings | 264 (216 to 304) ms | 272 (248 to 288) ms | no proven difference | 248 → 256 ms | 200: missed |
| `form` | Opening the report form | 128 (120 to 168) ms | 144 (120 to 160) ms | no proven difference | 128 → 128 ms | 200: met |
| `menu` | Opening the profile menu | 128 (120 to 160) ms | 136 (120 to 192) ms | no proven difference | 128 → 112 ms | 200: met |
| `later` | Downloaded in the background after `kb`, before the tap on "I agree" | 0 KB | 128.6 KB | more, on purpose: the map's own files (1.2) | 0 → 128.6 KB | |
| `pin-kb` | Asked for before the first pin, returning person, empty cache | 987.4 KB | 415.9 KB | smaller | 987.4 → 415.9 KB | |
| `pin-cached` | First pin, full cache | 2560 (2182 to 2996) ms | 1637 (1556 to 1916) ms | faster | 2391 → 1620 ms | |

"The checker" is an agent that built both versions from a fresh checkout and measured again, at a slowdown of 4.8 (`docs/speed/stage-1-checker.json`). All sizes agree, and so do `terms`, `reacts`, `pin` and `pin-cached`: each clearly faster in both sittings, and `pin` still over its target. What didn't come out the same:

- `agree` was faster again, but the two ranges overlapped, so that sitting alone doesn't prove it. "Not slower" holds in both.
- `agree-read` missed "not slower" by 21 ms. So it was measured once more on its own, 15 runs each at a slowdown of 4.35: 900 (881 to 947) ms before, 875 (790 to 967) ms now (`docs/speed/stage-1-agree-read.json`). It isn't slower.
- `move` was 199 ms, just inside its target of 200. It is on the edge.
- `agree-read` before, `blocked` before, `key`, `move`, and `card`, `form` and `menu` now were 11 to 21 percent lower than here. So the times of the taps are only good to about 20 percent. No claim of "faster" rests on them.
- Another check ran for up to two minutes early in that sitting.

```bash
NEW=fd76638 speed --calibrate --runs 7
NEW=fd76638 speed --only read --runs 15 --cpu 4.35
```

## Not shown by a command here

- The sentences in the parts "What went badly", where they tell what happened and not what the final commit does, and the tries under "The first pin at the end of stage 2".
- 9.6 and 9.12 are about privacy. The checks for them are in the database's row. What they were is with the owner.
- 1.28, a language whose file failed once, from stage 1. Now that there are other languages, 1.13's check covers it.
- 5.5, a check that typed into the wrong field: it happened about once in 160 tries on a busy machine, so one run shows nothing.
- The lamp's drawing speed (8.2), 38 to 42 pictures a second before and 60 after at 390x844: measured with a script outside the repository, in Chrome without a graphics chip, which exaggerates it.
- Whether the real site is faster or slower than this. Vercel can send files in the Brotli format, which would make the files before the first pin about 14 KB smaller than here (calculated, not measured).
- Real iPhones and Android phones, Safari and Firefox, a real Supabase project, and Vercel. Every number here is from Chromium on a slowed computer. (The flow scripts were tried once in Safari's engine for Linux: `AUDIT.md`, "Tried in Safari's engine".)
- The real Google, for the Translate button, and the real Cloudflare: both have stand-ins here.
- The videos of both visits, before and after: the owner has them. They aren't in the repository.
