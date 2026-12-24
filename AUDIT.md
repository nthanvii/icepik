# Audit: make ICEPik faster, then easier to change

The full record of this work. The owner reads this file instead of the code, so every problem found is in it. A new session continues from the first open step below.

## Steps

- [x] 1. Look at the other open work (below, "Open work")
- [x] 2. Create `refactor/audit` from `origin/main` and merge the approved layout baseline
- [ ] 3. Write `scripts/measure-speed.mjs` and record the baseline
- [ ] 4. Audit the code, one area at a time
- [ ] 5. Checkpoint 1: the owner says which items to do
- [ ] 6. Stage 1, loading, on `refactor/1-loading`
- [ ] 7. Stage 2, the map, on `refactor/2-map`
- [ ] 8. Stage 3, the rest, on `refactor/3-rest`

## Start

- `refactor/audit` starts at `origin/main` = `0b2af950e382c37f54c1ae0d40db930be65e4d8a` (24 December 2026), the same commit the brief's starting numbers were measured at. So no other work has changed the app since.
- `origin/layout-baseline-redesign` (`8dd61cb`, pull request 35) is merged in at `39bd346`. It changes only `scripts/layout-baseline.json`.

## Open work

Looked at on 24 December 2026.

| Branch | What it holds | The app's code |
|---|---|---|
| `distance-units` | Merged as pull request 36. Its files say the same as `main`, apart from the later contrast fixes of pull request 37. | Nothing unmerged |
| `layout-baseline-redesign` (pull request 35, open) | The layout baseline after the redesign | None. Merged into this branch |
| `i18n-glossary` (pull request 33, open) | The glossary, and changes to `messages/en.json`, its notes, `docs/translation.md` and `scripts/i18n/` | None. These are all translators' files |
| `claude/clever-heisenberg-qtz1hp` | The same commit as `main` | None |
| `deslop/notes`, `look/notes` | Notes only: ignored, never merged | None |

No unmerged branch changes the app's code, so no item overlaps with open work today.

**Translation** (`npm run i18n:status`): 945 English texts. Spanish (`es`) has 0 of 945 and Indonesian (`id`) 0 of 919. There is no glossary on `main` yet. Both languages are switched off and have no file. Stage 3 waits until both are complete.
