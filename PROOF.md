# Proof: ICEPik loads faster

**Checked on 25 December 2026.** Agents that had only the repository and this file ran the commands again, each from a fresh checkout. Every number of the bug fixes and the flow checks came out the same. Where the speed differed, it says so below. Of the accessibility check they repeated only the two sizes with failures, 360x667 and 320x200.

Every claim here has a command that shows it. Claims that no command can show are left out, or are listed at the end as not shown. What each change does and why is in `AUDIT.md`, under the same item number.

Stage 1 (loading) is on the branch `refactor/1-loading`, from `c328fd0` to `fd76638`. "Before" is always `0b2af95` (24 December 2026), where all this work started. So the difference also holds pull request 38, the photo covers. The checks never reach a real service: the database is a stand-in on this machine, map tiles are made up, and everything else has a proxy at an address where nothing answers.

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
  (cd "$d" && { [ -z "$2" ] || { npm run -s i18n:pseudo && export NEXT_PUBLIC_I18N_DEV=1; }; } &&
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
# on the build of the commit <app> ("dev" behind it: with the language en-XA).
# alone: the same for a check that starts its own servers, or needs none.
# STANDIN=<commit> takes the stand-in database from another commit.
# The app's own output is in ../app-3000.log, the check's in ../check.log.
prepare() { # build or install, <app>, <scripts>
  local dev=; [[ $2 == *dev ]] && dev=dev
  $1 "${2%dev}" $dev || return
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

# speed <options>: measures 0b2af95 and the end of stage 1, taking turns.
speed() {
  build 0b2af95 && build $END && standins $END && serve 0b2af95 3000 && serve $END 3100 &&
    "${OFFLINE[@]}" node "$P/$END/scripts/measure-speed.mjs" --out "$P/speed.json" --url http://127.0.0.1:3000 --compare http://127.0.0.1:3100 --labels 0b2af95,$END "$@"
  stop
}

# largest <commit>: the longest files of code and styles, in lines.
largest() {
  git -C "$REPO" ls-tree -r --name-only "$1" -- app lib scripts | grep -E '\.(tsx?|css|mjs)$' |
    while read -r f; do echo "$(git -C "$REPO" show "$1:$f" | wc -l) $f"; done | sort -rn | head -8
}
```

`try A B "command"` builds the commit A in a folder of its own, takes the check from the commit B, starts the app and the stand-ins, and prints the totals (checks, passed, failed), then what failed, then the exit code.

## Speed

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
speed --calibrate --runs 7
speed --only read --runs 15 --cpu 4.35
```

## Every check, before and at the end of stage 1

Run on 25 December 2026 with these commands. The numbers are checks, passed, failed. The scripts have more checks than before: stage 1 added some, and 49 of the new ones in `photo-flows.mjs` came with pull request 38. For the numbers of `0b2af95`, put it in place of both commits.

| Check | `0b2af95` | `fd76638` | Command |
|---|---|---|---|
| `setup-flows.mjs` | 135, 135, 0 | 207, 207, 0 | `try fd76638 fd76638 "node scripts/setup-flows.mjs --server-log ../app-3000.log"` |
| `recovery-flows.mjs` | 47, 47, 0 | 87, 87, 0 | `try fd76638 fd76638 "node scripts/recovery-flows.mjs --server-log ../app-3000.log"` |
| `photo-flows.mjs` | 92, 92, 0 | 147, 147, 0 | `try fd76638 fd76638 "node scripts/photo-flows.mjs"` |
| `alerts-flows.mjs` | 131, 131, 0 | 132, 132, 0 | `alone fd76638 fd76638 "node scripts/alerts-flows.mjs"` |
| The demo's SQL | new | 7, 7, 0 | `alone fd76638 fd76638 "node scripts/demo-sql-check.mjs"` |
| Glass and lamp colours | 566, 566, 0 | 566, 566, 0 | `alone fd76638 fd76638 "node scripts/glass-contrast.mjs"` |
| Change of language, build with `en-XA` | new | 5, 5, 0 | `try fd76638dev fd76638 "node scripts/setup-flows.mjs --only language"` |
| Layout, 7 sizes, light and dark | 0 differences in 286 screens | 0 differences in 286 screens | `try fd76638 fd76638 "node scripts/capture-layout.mjs --compare"` |
| Accessibility, 9 sizes, light and dark | 4 failures: 3 are item 10.2 (360x667, light, the links in the map's credit), 1 is item 10.3 (320x200, the edge of the search field) | the same 4 failures in 1,162 screens | `try fd76638 fd76638 "node scripts/a11y-audit.mjs"` |
| The build | passes | passes | `build fd76638` |
| Linter, types and texts | pass | pass | `(cd "$P/fd76638" && npm run -s lint && npx tsc --noEmit && npm run -s i18n:check; echo "exit $?")`, after the build |

In the made-up long language `en-XA` the layout has 36 differences to the starting version, all in the card of a sighting on a computer or tablet. They come from pull request 33, which shortened "2 confirmations" to "2 yes", so the card needs fewer lines. With those four texts put back in a scratch copy, all 286 screens show 0 differences. The accessibility check gives 76 failures in `en-XA`, as many as at the start, with the causes in items 10.2 to 10.4. No command here shows these two, because they need files that are only in the scratch folder.

## Bugs fixed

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
| 1.10 | While the sign-in service was down, the page waited for it: about 26 seconds to the first pin (in `../proof/check.log`) | `dff9f66`: 11, 4, 7 | `4a63146`: 11, 11, 0 | `try C 4a63146 "node scripts/recovery-flows.mjs --only outage"` |
| 1.27 | See `AUDIT.md` | `914ad74`: 20, 17, 3 | `599caaf`: 20, 20, 0 | `try C 5681421 "node scripts/recovery-flows.mjs --only outage"` |
| 1.29 | See `AUDIT.md` | `86b6685`: 41, 35, 6 | `43e2504`: 41, 41, 0 | `try C fd76638 "node scripts/recovery-flows.mjs --only outage"` |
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

| `0b2af95` | `fd76638` |
|---|---|
| 8,075 `app/globals.css` | 7,075 `app/globals.css` (what left it is in `app/base.css`: 1,094) |
| 2,839 `app/_components/map-app.tsx` | 2,957 `app/_components/map-app.tsx` |
| 1,378 `scripts/alerts-flows.mjs` | 1,629 `scripts/setup-flows.mjs` |
| 1,321 `app/_components/settings-dialog.tsx` | 1,551 `scripts/photo-flows.mjs` |
| 997 `scripts/setup-flows.mjs` | 1,385 `scripts/alerts-flows.mjs` |
| 969 `scripts/lib/app-states.mjs` | 1,321 `app/_components/settings-dialog.tsx` |
| 959 `scripts/photo-flows.mjs` | 1,094 `app/base.css` |
| 937 `app/_components/setup-screen.tsx` | 976 `scripts/lib/app-states.mjs` |

```bash
largest 0b2af95
largest fd76638
```

## What went badly

- **The first pin misses its target.** It comes after 3.1 s instead of 2.5 s or less. That target is due at the end of stage 2. Before the pin the phone still asks for 416 KB, which alone take about 2.1 s on this connection.
- **Goals missed**, all for stage 2: the main thread is still blocked for about 1.1 s (goal 0.3 s), and a key in the search, moving the map, opening a pin and opening Settings take longer than 200 ms. Stage 1 didn't make them faster.
- **The terms can be read after 0.6 s but accepted only after 2.1 s**, because "I agree" needs the code. Before, both came after 2.8 s.
- **`map-app.tsx` got longer**, not shorter: 2,839 lines before, 2,957 now. Waiting for code that comes later needs code of its own. The file is split in stage 2.
- **Bugs that these changes caused**, all found by the reviews and fixed before the stage ended: 2.49, 2.50, 2.54, 1.32, 1.33, and 1.28, which can't happen before a second language is on. The fix of 2.50 took three rounds: the first forgot Back, Ctrl+K and a double click, and the second got the double click only half right.
- **Side effects that stay**, all rare, as the owner decided: 1.31, 2.48, 2.51, 2.53 and 2.56. For stage 2: 1.34, 1.35, 1.36 and 2.58. Older, but longer or in more cases now: 1.30 (stays), 2.55 (stage 3) and 5.30 (the owner is asked).
- **Changes taken out again:** 1.9 (no longer asking for the font ahead of the code) showed no clear gain. The first fix of 2.4 wasn't needed any more once the map started together with its screen; its check stays.
- **Checks that were wrong:** the stand-in for Supabase lost accounts that the real one keeps, so a check failed by chance (5.29). The new check for 3.10 tried only half of the fix, the one for 4.44 never touched the photo itself, and the one for "nothing is sent before I agree" missed a connection opened by the very first script. The stand-in refused sessions only in an older format of Supabase, no check covered a server action that renews a session itself, and one theme check could fail on a busy machine. All are corrected.

## Not shown by a command here

- Speed in Spanish and Indonesian. The brief sets the same targets for them. The owner asked to leave the translation alone until it is checked, so that is measured afterwards.
- 1.28, a language whose file failed once: it needs a second language, and none is switched on. It was tried in a scratch copy with Spanish on.
- 5.5, a check that typed into the wrong field: it happened about once in 160 tries on a busy machine, so one run shows nothing.
- What 1.27 and 1.29 are about: `AUDIT.md` tells it once they are live.
- Real iPhones and Android phones, Safari and Firefox, a real Supabase project, and Vercel. Every number here is from Chromium on a slowed computer.
- The videos of both visits, before and after: the owner has them. They aren't in the repository.
