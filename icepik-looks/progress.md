# ICEPik looks: progress

New session, or after a break or a summary: read [brief.md](brief.md) and this file, then go on with "What comes next".

## What comes next

Setup is done. Part 1 hasn't started: the owner starts it with /goal. Its first steps are:

1. Fetch main, make look/base from the latest origin/main, and write that commit under "Commits".
2. Read the few files the brief names in `<context>`.
3. Write the four ideas, compare them, and send them to the owner in one short message.

## Commits

- "origin/main" in the part 1 checks: not set yet (the commit look/base starts from)
- "origin/main" in the part 2 checks: not set yet (the commit merged into the winner)

## Branches and worktrees

Worktrees sit in `.claude/worktrees/`, which `.git/info/exclude` lists. A new cloud session starts without both, so make them again.

| Branch | Worktree | State |
| --- | --- | --- |
| look/notes | .claude/worktrees/look-notes | pushed, orphan branch |
| look/base | | not made yet |
| look 1 to 4 | | not named or made yet |

AGENTS.md rule for commits: name no AI model, and add no Co-Authored-By or session lines.

## The four ideas

Not written yet.

## Each look: colours, typefaces and main decisions

Nothing yet.

## Code map

One line for each file read: what it does and where the important parts are. Nothing yet.

## Part 1 checklist

Tick a box only when the work is done, and write the proof beside it: the command and what it printed, or the file and what you saw in it. Items marked "each look" get one box per look.
- [ ] The four ideas are written, compared and sent to me.
- [ ] look/base: the theme choice works in the setup and in Settings, the map follows it both as vectors and as plain pictures, a saved choice loads without a flash, and "Clear this device" removes it. setup-flows.mjs passes with the new step. The four things that are easy to miss are done, and list 0 suggests new wordings for settings.setupIntro and settings.setupIntroDemo.
- [ ] look/base: messages/en.json has only new keys compared with origin/main, plus the changed terms. Every new key has a note, and npm run i18n:check passes. If it fails only because a translation is missing or out of date, list those keys for the translators.
- [ ] The sheet of the four home screens is pushed and I have its link.
- Each look: the seven screens work in dark and light mode. Proof: one line per screen.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: you improved it at least twice. Proof: what was weakest each time and what you changed.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: every icon morphs or redraws its lines, and the calm version works. Proof: you looked at frames from the middle of the icons GIF and saw one real shape each time, not two overlapping icons.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: the eight small moments have their own version.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: leftovers.mjs reaches every screen and finds 0 leftover texts. You also read the git diff for texts that rarely show, such as errors.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: no existing text is lost or changed. Compare the texts that leftovers.mjs --all lists for the look with those for origin/main. The only differences are your new texts, the terms, the setup's step numbers, and the times, test usernames and emoji that change on every run. That list also holds hidden texts, so check in the pictures that every label people see today can still be seen.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: at 390x844 and 360x667, fit.mjs --lang en finds no problem on the seven screens, except texts on the list that only another wording can fix, and at 390x844 fit.mjs --lang en-XA finds no sideways scrolling.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: every text on the seven screens that doesn't fit in English on a phone, in today's app or in the look, is on the look's list in fixes.md with your fix and its pictures. So are the bottom navigation and any text that the look makes untrue. No existing words are changed, apart from the terms.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: npm run build and npm run lint pass, glass-contrast.mjs passes in both modes, and a11y-audit.mjs finds no failures on the seven screens at 390x844, so the look I pick can keep its colours.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: git diff shows no change to package.json, package-lock.json, proxy.ts, public/sw.js, scripts/layout-baseline.json or POLICY_VERSION.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: the icons and the phone home screen work in Playwright's WebKit, the engine iPhones use. The repo's scripts only test Chromium. You may download WebKit and the system libraries it needs, outside the repo. If it can't run, tick this with "not tested" and the error, and I'll check on an iPhone.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- [ ] A second pair of eyes: a fresh subagent that hasn't seen the work looked at grey copies of the sheets and could tell the four looks apart, then looked at the real ones and named anything from the list of looks to avoid. You fixed what it found.
- [ ] All 28 sheets, the single screenshots and every look's GIFs exist. You looked at every sheet and at a few frames of every GIF. Proof: the file counts.
- [ ] icons.html works, and every picture and link in README.md and its pages is correct.
- Each look: its preview link is on its page. If there's no preview or you can't find it, say so.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- [ ] The six look/ branches are pushed with nothing left uncommitted, and you pushed nothing to main and opened no pull request. Proof: git status and git ls-remote.

## Part 2 checklist

Same rules as in part 1.
- [ ] The branch is up to date with origin/main, every text from the translators is kept, and any mix I asked for is in.
- [ ] Every screen is finished in dark and light mode, with its pressed, focused, loading, empty and error states. Proof: one line per screen.
- [ ] The part 1 checks on texts, build, lint, contrast, unchanged files and WebKit pass on every screen.
- [ ] setup-flows, recovery-flows, alerts-flows, photo-flows and a11y-audit pass, as they do on origin/main today.
- [ ] fit.mjs --lang en-XA finds no problem on any screen that origin/main doesn't have, on phone and desktop. Spanish and Indonesian fit too, if they're in the repo by then. The only exceptions are texts on the list that wait for my approval.
- [ ] The only existing texts you changed are the terms and those I approved, word for word. Every text that doesn't fit in English or en-XA, on any screen, is on the winner's list in fixes.md with your fix and its pictures, marked approved or waiting. That includes texts that already fail in today's app.
- [ ] With the processor slowed down 4 times, to match a mid-range phone, animations are as smooth as in today's app. Proof: the frame times of both.
- [ ] You've told me how much the download grew. Keep that small, because speed work comes next.
- [ ] There are new GIFs of the final icons and before-and-after screenshots, on look/notes.
- [ ] The winner's branch has no working files: no icepik-looks/ folder, brief, checklist, progress notes, comparison sheets, GIFs, vercel.json or test scripts made for this task. Changes to the repo's own scripts stay. Proof: git diff --name-status against origin/main, with every added file explained.
- [ ] The branch is pushed, and its preview link and every new or changed text are ready for the report.
