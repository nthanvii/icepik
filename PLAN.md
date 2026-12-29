# Plan: photos on reports

The demo at `/demo` and its Supabase project, which this plan names in many places, were given up on
29 December 2026: phase 3 needs another test project.

Optional photos on sighting reports, from saved accounts more than an hour old, that never carry the
file's metadata, can be seen only while their pin is on the map and are deleted by the hourly cleanup.
**Switched on 17 December 2026** (`photos: true` in `lib/features.ts`), with the owner's approval of
the layout and the policy text (`POLICY_VERSION` "2026-12-17"). The owner ran the migration, deployed
`purge-photos` and set its Vault secrets on the real project. The demo project isn't set up yet, so
photos are off on `/demo` (`demoPhotos: false`) at the owner's request. Where the questions at
the end have no answer yet, the recommended answer was built; each is easy to change. Nothing has
touched the demo project, the real project or Vercel. The previous PLAN.md (account recovery screens,
all done) is in git history at `b674278`.

Branch: `claude/friendly-mayer-yr7kj8`, from `origin/main` (`b674278`), with `main` merged in at
`bfd9fd7` (the policy, settings and setup texts moved into the message files).

## Checklist

- [x] Phase 1. Plan written and pushed; waiting for the owner's approval and answers to the questions
      at the end
- [x] Phase 2. Build against the mock (built before approval, at the owner's request to try it; the
      recommended answers to the questions below are what was built)
  - [x] Layout baseline compared (on this branch: see "Results" below for what moved and why)
  - [x] Database: migration, schema, types, handoff (the demo runs the same schema and the same
        hour; its own file did need a change, made later: `AUDIT.md`, 9.2)
  - [x] Server: `app/actions/photos.ts`, `lib/jpeg.ts`, the `purge-photos` Edge Function
  - [x] Browser: re-encoding (`lib/photos.ts`), the report form, the sighting card, the photo viewer
  - [x] Texts in `messages/en.json` and notes; the policy text drafted (now kept under "Policy text
        (draft for the 23 December update)", out of `policy.tsx` until photos switch on)
  - [x] `scripts/mock-supabase.mjs` extended (with a fixture pin that has two photos);
        `scripts/photo-flows.mjs` new
  - [x] Contrast, accessibility, layout and i18n checks cover the new parts and pass
- [x] Catch-up (handoff "PHOTOS CATCH-UP", 17 Dec 2026): merge switched off
  - [x] 1. `origin/main` merged (PRs #26–#30); the photo states use the shared helpers of
        `scripts/lib/app-states.mjs` and `scripts/lib/cli.mjs`
  - [x] 2. `lib/features.ts` with `photos: false`, read by the form, the card, `map-app.tsx` and
        `app/actions/photos.ts` (every call answers `photosUnavailable`); `next.config.ts` passes
        `NEXT_PUBLIC_FEATURES_FOR_CHECKS` through, empty in production
  - [x] 3. `POLICY_VERSION`, `policy.tsx` and the `policy.*` texts and notes exactly as on `main`
  - [x] 4. Photo texts (`report.*`, `card.photo*`, `error.photo*`) kept with their notes
  - [x] 5. Checks follow the switch: photo states skip with a one-line notice on a photos-off build;
        `photo-flows.mjs` on `scripts/lib/cli.mjs` and stops with `photos-off` on such a build
  - [x] 6. Checks: see "Results (catch-up)"; the photos-build runs were skipped at the owner's request
  - [x] 7. Pull request into `main`
- [x] Switched on (17 Dec 2026, the owner's go-ahead): the photo parts restyled and approved, `photos:
      true`, the policy's photos item with `POLICY_VERSION` "2026-12-17", the layout baseline
      re-recorded (only `report-form` moved; `card-photos` added); see "Results (switched on)"
- [x] Off on `/demo` (owner's request): `demoPhotos: false` in `lib/features.ts`, read by the form,
      the card and `app/actions/photos.ts`; `photo-flows.mjs` checks `/demo` shows and accepts no
      photos, and runs the full flows there on a build with `NEXT_PUBLIC_FEATURES_FOR_CHECKS=demoPhotos`
- [ ] Phase 3. Demo project, every flow end to end (list under "Testing"), then the demo put back
- [ ] Phase 4. Final checks, branch pushed, compare link and report handed over

## Results (switched on, 17 Dec 2026)

On a local production build with no check override, so photos are on through `lib/features.ts`:

| Check | Result |
| --- | --- |
| `scripts/photo-flows.mjs` | 89 of 89 |
| `scripts/capture-layout.mjs --compare`, before re-recording | 64 differences, all in `report-form` (the photo line), and 14 new `card-photos` states; nothing else moved |
| Baseline re-recorded (owner's OK), then `--compare` | No differences in 286 screen states |
| `npm run i18n:check` | 0 problems in 1921 checks |
| With `demoPhotos: false`: `photo-flows.mjs` | 49 of 49 (`/` in full; on `/demo`, no photo line or button, no photos and no photo request on the card, the server refuses a demo photo request) |
| With `demoPhotos: false`: `capture-layout.mjs --compare` | No differences in 286 screen states |
| A build with `NEXT_PUBLIC_FEATURES_FOR_CHECKS=demoPhotos`: `photo-flows.mjs` | 89 of 89 (the full flows on `/demo` too) |

## Results (catch-up, 17 Dec 2026)

On a local production build with photos switched off, against the stand-ins:

| Check | Result |
| --- | --- |
| Scratch probe (outside the repo): the form, the card of the fixture pin with two photos, and hand-made calls to the three photo actions | 6 of 6: no photo line or button, no photos and no photo request on the card, upload and load refused with `photosUnavailable`, `photosAvailable` answers `false` |
| `scripts/capture-layout.mjs --compare` | No differences in 272 screen states; photo states skipped with the notice |
| `scripts/recovery-flows.mjs` | 45 of 45 |
| `scripts/setup-flows.mjs` | 76 of 76 |
| `scripts/alerts-flows.mjs` | 124 of 124 |
| `scripts/photo-flows.mjs` on this build | Stops with `photos-off`, exit 2, as designed; `--help` exits 0, an unknown flag exits 2 |
| `npm run lint`, `npx tsc --noEmit` (after the build), `npm run build` | Clean |
| `npm run i18n:check`, `npm run i18n:status` | 0 problems in 1919 checks; status runs (no Spanish or Indonesian files yet) |
| `scripts/a11y-audit.mjs`, every state | Stopped part-way at the owner's request (no failures before it stopped) |
| Photos build (`NEXT_PUBLIC_FEATURES_FOR_CHECKS=photos`): `photo-flows.mjs` and the a11y photo states | Not run after the catch-up, at the owner's request; phase 2's runs below were before it |

No baseline was re-recorded.

## Results (phase 2, 17 Dec 2026)

Every check ran against the stand-ins (`scripts/mock-supabase.mjs`, with the demo on a second one) and
a local production build; nothing reached Supabase, Vercel, CARTO, Nominatim, Google or OpenAI.

| Check | Result |
| --- | --- |
| `node scripts/photo-flows.mjs` (new; `/` and `/demo`) | 89 of 89 pass, twice in a row |
| `scripts/a11y-audit.mjs`, photo states (`card-photos`, `photo-viewer`, `report-form`, `report-photos-wait`, `report-photos`) at every size, light and dark | 96 screen states, no failures |
| `scripts/a11y-audit.mjs`, every state | 896 screen states; the only failures are the 3 alert states, which need a build with a throwaway VAPID key (not made here), and 2 from a test race since fixed (the photo states pass on their own run above) |
| `scripts/glass-contrast.mjs` (run by the audit) | 186 of 186 (photos use no glass) |
| `scripts/capture-layout.mjs --compare` | Only `report-form` moved, at every size: the new photos line adds one row, so the modal grows and its buttons move down (64 differences, all in that state). `card-photos` is new (14 states). The baseline is **not** re-recorded: that needs the owner's OK (question 9) |
| `scripts/i18n/check.mjs` | Passes: 1920 checks, 20 database messages |
| `scripts/i18n/leftovers.mjs` (en-XA dev build), files of this change | 0 leftover texts |
| `eslint` on every changed file; `tsc` | Clean (tsc's only errors are the existing `public/brand/*.svg` imports) |
| `next build` | Passes |
| Database on a local Postgres 16 with stand-ins for Supabase's schemas: the old schema plus the migration (twice), and the fresh schema | Both load; every rule as designed: anonymous, saved 5 minutes ago and old-but-just-saved refused, saved 2 hours ago allowed, someone else's report and a report 11 minutes old refused, 4th photo refused, 5000 px refused, direct writes refused, rows hidden until ready and while Disputed, nothing readable after expiry, the cleanup lists the files and calls the function only with both Vault secrets; deleting an account needs a recent password and removes its reports' photos (the reports stay) |
| `lib/jpeg.ts` on a Pillow JPEG carrying EXIF and GPS | APP1 removed; the file still decodes; truncated files and PNGs refused |

`photo-flows.mjs` covers: the line for an anonymous account and for one saved under an hour ago (no
button); a browser whose clock is wrong offers photos and the database refuses them, the report still
posts; an account saved over an hour ago adds photos; a non-picture, a HEIC file in Chromium, an 11 MB
file and a 4th photo are refused with their messages while the category and description stay; Remove
works by keyboard and moves focus to Add; the 3 stored files are JPEGs ≤ 1600 px with no APP1–APP15
or COM segment, none is the original; the card shows them from `blob:` addresses; the viewer opens and
Escape closes only it; Storage refuses the files to anyone but the server; the app's own photo request,
sent again after the pin expires, fails, and the cleanup deletes the files but keeps those of pins
still on the map. Hand-made uploads (the app's request sent again with other contents): a JPEG with
GPS is stored without it; a PNG, a 950 KB JPEG, a 2000 px JPEG and a non-picture are refused by the
server; a 2 MB JPEG by Next's body limit; a 4th photo, an anonymous account and someone else's report
by the database.

Built with the recommended answers to questions 1–8, 11, 12 and 14. Not done yet: phase 3 (needs the
owner's setup on the demo project, question 13) and the owner's approval of questions 9 and 10.

Scratch tools used (outside the repo, never touching real services): a local PostgreSQL 16 with SQL
stand-ins for Supabase's `auth`, `storage`, `vault`, `net` and `cron`; Pillow and ImageMagick for test
images; small Playwright scripts for screenshots; a Node script for `lib/jpeg.ts`.

## Rules this follows

AGENTS.md throughout. In particular: no new package, no CSP change, no `next.config.ts` change; the
database changes below need the owner's OK; the layout changes below need the owner's OK, and
`scripts/layout-baseline.json` is re-recorded only for the states the owner approves; the policy text
needs the owner's OK and a new `POLICY_VERSION`; every new text goes to `messages/en.json` with a note;
nothing logs a photo, an id or a coordinate; photos go to no translation or AI service.

## How it works, in one paragraph

The browser decodes each chosen file and draws it on a canvas. The JPEG made from that canvas is the
only thing that leaves the device, so EXIF, GPS, XMP and camera data never do. It is sent through a
server action, like posting and voting today, so Supabase sees Vercel's IP address, not the
reporter's. The server checks the bytes. It asks the database, with the reporter's own session, for a
photo slot: the database checks the account is saved and an hour old, that this account posted the
report minutes ago, and that the report has fewer than 3 photos. Then the server stores the photo with
the secret key in a private bucket that nobody else can read or write. To show a photo, the server
first reads the photo's row with the viewer's session (row level security: the pin must still be on
the map), then fetches the bytes with the secret key and returns them in the response, and the browser
shows them from a `blob:` address. No photo has a URL anyone can save. When the pin expires or is
deleted, the row is gone or unreadable at once, and the hourly cleanup deletes the file.

## Storage bucket and access rules

- **Bucket `sighting-photos`**, created by the migration (`insert into storage.buckets`): not public,
  `file_size_limit` 1 MB, `allowed_mime_types` `{image/jpeg}`.
- **No policies on `storage.objects` for this bucket**, so `anon` and `authenticated` can't upload,
  download, list or make signed URLs. A signed URL made while a pin is live would keep working after it
  expires, so nobody but the server may read the bucket. The migration checks that no existing policy
  on `storage.objects` already grants this bucket to everyone (it stops if one does).
- **Only the server's secret key reaches it** (`lib/supabase/admin.ts`: `createAdminClient()` for the
  real map, `createDemoAdminClient()` for `/demo`). Uploads made with the secret key have no `owner`,
  so `storage.objects` never holds the reporter's user id. Preview deployments have no secret key:
  there, photos can't be added or shown, and the form and card say so.
- **Object names** are `<photo id>.jpg`, where the photo id is a random UUID from the database. They
  contain no sighting id, user id or time.
- **Upload options:** `upsert: false`, `contentType: image/jpeg`, `cacheControl: "0"`.

## Database changes and migration

New file `database/migrations/20261217_sighting_photos.sql` (one transaction, safe to run twice), the
same changes in `database/icepik_schema.sql` for new projects, `database.types.ts` by hand, and a
"Photos" section in `docs/database-handoff.md` with the owner's steps.

- **`sightings.photo_count`** `smallint not null default 0 check (between 0 and 3)`: how many photos
  are ready. A trigger on `sighting_photos` keeps it up to date while the pin is active, like the vote
  counts; `prepare_new_sighting()` sets it to 0 on every post. The map already loads `select("*")` and
  Realtime sends the column, so a card knows how many photos to make room for, and a pin without
  photos costs no server call.
- **`sighting_photos`** (no user id, no time):
  `id uuid primary key default gen_random_uuid()`,
  `sighting_id uuid not null references sightings on delete cascade`,
  `position smallint check (between 1 and 3)`, `width`, `height` (`smallint`, 1 to 1600),
  `ready boolean not null default false`, `unique (sighting_id, position)`.
  Row level security: anyone may read a row that is ready and whose sighting is active (and, if
  question 6 is yes, not Disputed). No insert, update or delete policy, and those grants are revoked
  from `anon` and `authenticated`.
- **`reserve_sighting_photo(target_sighting_id, photo_width, photo_height)`**, `security definer`,
  `authenticated` only. With the caller's own session, it refuses with these messages (each maps to a
  code in `lib/errors.ts`):
  - an anonymous account: "Save your account to add photos."
  - a saved account saved less than an hour ago: "You can add photos an hour after saving your
    account." (see question 2 for which time counts; read from `auth.users`, so nothing new is stored)
  - a report this account didn't post, that has expired, or that was posted more than 10 minutes ago:
    "You can only add photos to a report you just posted."
  - a report that already has 3 photos: "A report can have up to 3 photos."
  It locks the sighting row, inserts the next position and returns the new photo id.
- **`photo_uploaded(p_photo_id)`** and **`photo_upload_failed(p_photo_id)`**, secret key only: mark the
  row ready after the upload, or delete it when the upload failed.
- **`photos_to_delete()`**, secret key only: the names of objects in the bucket that no live row points
  to (the pin expired or was deleted, or a slot was reserved more than 20 minutes after its pin was
  posted and never filled). For the Edge Function below.
- **`purge_expired_links()`** (the hourly cleanup that already deletes who posted and voted) also
  deletes the photo rows of expired sightings and unfilled slots, and then, if `photos_to_delete()`
  has anything, calls the `purge-photos` Edge Function once with `net.http_post` (`pg_net`). The
  function's URL and its header secret are read from Supabase Vault (`icepik_purge_photos_url`,
  `icepik_purge_photos_secret`); when they aren't set, the rows are still deleted and the call is
  skipped.
- **`delete_my_account()`** (if question 7 is yes) first deletes the photo rows of the account's
  active reports.
- **Extensions:** `pg_net` (`create extension if not exists pg_net`).

**Edge Function `supabase/functions/purge-photos/index.ts`** (no package, like `push-sightings`):
checks the `x-icepik-purge` header against its secret, calls `photos_to_delete()` and removes those
objects through the Storage API with the function's own built-in secret key, 100 at a time. It logs
only counts. Deployed with `--no-verify-jwt`. The secret key never goes into the database.

**When a photo stops being readable, and when it's deleted:**

| Event | Unreadable | File deleted |
|---|---|---|
| Pin expires (`expires_at` passes) | At once: the row policy checks `expires_at > now()` | Next hourly cleanup |
| Poster deletes the pin | At once: the row is deleted with the sighting | Next hourly cleanup |
| `reset_demo()` on the demo | At once | Next hourly cleanup |
| Upload never finished | Never readable (not ready) | Next hourly cleanup |

## Content-Security-Policy

**No change.** The browser never talks to Storage: uploads and downloads go through server actions
(`connect-src 'self'`), and photos are shown from `blob:` addresses, which `img-src` already allows.
`next.config.ts` doesn't change either: each photo is its own server action call and is kept under
900 KB, inside the 1 MB default body limit (`node_modules/next/dist/docs/.../serverActions.md`).
`Permissions-Policy: camera=()` stays. It covers the camera API, not the phone's photo picker; the
picker's "Take Photo" is checked on a real phone by the owner (question 13).

## Re-encoding in the browser (`lib/photos.ts`)

1. **Check the file before reading it all:** at most 10 MB (10 × 1024 × 1024 bytes); the type from
   its first bytes, not its name or MIME type: JPEG, PNG, WebP, or HEIC/HEIF (`ftyp` brands `heic`,
   `heix`, `hevc`, `mif1`, `msf1`). Anything else, or a 4th photo, is refused with a message; the rest
   of the form, and the photos already chosen, stay.
2. **Decode** with an `<img>` from a `blob:` address (`img.decode()`). Browsers apply the EXIF
   orientation when drawing, so photos come out the right way up.
3. **Draw** onto a canvas no larger than 1600 px on the long side (smaller photos keep their size),
   over white (PNG transparency).
4. **Encode** with `canvas.toBlob("image/jpeg", 0.82)`; if it's over 900 KB, try 0.72 and 0.62, then
   scale down by 0.8 and repeat. A canvas JPEG has no EXIF, GPS, XMP, ICC profile, comment or
   original file name.
5. The preview in the form shows this new JPEG, so the person sees exactly what will be posted. The
   original `File`, its `blob:` address and the canvas are released at once; previews are released
   when the form closes. Nothing is written to storage on the device.

**The server doesn't trust the browser** (`lib/jpeg.ts`, no package): it accepts only `image/jpeg` up
to 900 KB that starts with `FF D8` and walks the JPEG markers to the image data. It reads the size
from the frame header (at most 1600 × 1600, matching the reserved width and height), and it removes
every APP1 to APP15 segment (EXIF, XMP, ICC, Photoshop and the rest) and every comment before
storing. A hand-made request with an original photo still stores no metadata.

**HEIC: no new package.** Safari on iPhone, iPad and Mac decodes HEIC, so HEIC works there. Chrome,
Firefox and Samsung Internet can't decode it. There the form says: "This browser can't open HEIC
photos. Choose a JPG, PNG or WebP photo, or use Safari." Decoding HEIC everywhere would need a
package (`libheif-js`: about 1.5 MB, LGPL) and `'wasm-unsafe-eval'` in the CSP: question 8.

## Screens and layout (needs the owner's approval)

- **Report form, eligible account.** Below "Details" (or "Add details (optional)" on phones): an
  "Add photos (optional)" button in the style of "Add details (optional)". It opens the system picker
  (`<input type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif">`,
  visually hidden). Under the button sits the warning, in the `small` help style: "Don't photograph
  faces or license plates. Photos are public while the report is on the map." Chosen photos show as
  a row of up to 3 square previews (72 px on phones, 88 px larger), each with a "Remove photo 1"
  button that is at least 24 × 24 px. The button reads "Add another photo" until there are 3, then
  goes away. Refused files get one `role="alert"` message under the row.
- **Report form, anyone else** (question 1, recommended): in the same place, one line in the help
  style and no button:
  - anonymous: "To add photos, save your account. You can add them an hour after saving."
  - saved less than an hour ago: "You can add photos from {time}." (the time is worked out on the
    device from the session; the database still decides)
  - no secret key (preview deployments): "Photos can't be added here."
- **Posting.** "Post sighting" posts the report first, exactly as today. Then the photos go one by
  one, with the button reading "Adding photo {number} of {count}…". If one fails, the report stays
  posted and the map's notice says "Your report is posted, but {count} photo couldn't be added." (a
  plural key). If the database refuses a photo (the hour rule, say), the notice gives that reason. A
  report without photos posts exactly as it does today.
- **Sighting card.** When `photo_count > 0`: a row of up to 3 square thumbnails under the description
  (placeholders of the final size, so nothing jumps). Each is a button, "Open photo {number} of
  {count}", with alt text "Photo {number} of {count} from this report". While loading it shows
  "Loading photo…"; if it fails, "This photo couldn't be loaded."; if the pin has gone meanwhile, the
  card handles it the way it handles an expired pin today. Cards without photos don't change at all.
- **Photo viewer.** A dialog with the photo as large as fits, its alt text, and a Close button
  (Escape closes it and focus goes back to the thumbnail). It uses the existing modal styles and no new
  glass.
- **Not in this change:** photos in the Reports list rows (Figma shows them; question 11), blurring
  faces or plates, captions.

The capture states to add: `report-photos` (3 previews and a refused-file message),
`report-photos-locked` (each of the three lines), `card-photos` (1 and 3 photos), `photo-viewer`. Every
existing state, the report form without photos included, must not move by more than 1 px. Only the
form's photo row, the card's photo row and the viewer are new.

## Texts (`messages/en.json`, with notes)

US spelling, like the rest of the app. Whole sentences with `{placeholders}` and plural keys:
`report.addPhotos`, `report.addAnotherPhoto`, `report.photosWarning`, `report.photoPreviewAlt`
("Photo {number}, as it will be posted"), `report.removePhoto`, `report.photoPreparing`
("Preparing photo…"), `report.photosLocked.anonymous`, `report.photosLocked.until`,
`report.photosUnavailable`, `report.addingPhoto`, `report.photosNotAdded` (plural),
`card.photoOpen`, `card.photoAlt`, `card.photoLoading`, `card.photoFailed`, `card.photoClose`, and
error codes `photoTooMany` ("You can add up to 3 photos. The others weren't added."), `photoTooBig`
(plural: "{count} photo is over 10 MB, so it wasn't added."), `photoType` ("Only JPG, PNG, WebP and
HEIC photos can be added."), `photoHeic`, `photoUnreadable` ("That photo couldn't be opened. Try
another one."), `photoNeedsAccount`, `photoAccountTooNew`, `photoNotYours`, `photoLimit`,
`photoInvalid`, `photosUnavailable`, `photoGone`. `lib/errors.ts` maps the four new database messages;
`scripts/i18n/check.mjs` already checks that table against the SQL.

## Policy text (in the app since 17 December 2026)

Approved by the owner on 17 December 2026 and in `policy.tsx` and `messages/en.json` with
`POLICY_VERSION` "2026-12-17". It is the wording that was
built and checked on `b15a147`, unchanged, as `messages/en.json` entries (the `<lead>` tag makes the
first words bold, as in the other privacy items).

- Privacy, **new** key `policy.privacy.photos`, in `PRIVACY` in `policy.tsx` right after
  `policy.privacy.sightingsPublic`:

  > <lead>Photos.</lead> A saved account can add up to 3 photos to a report it posts, starting an hour after the account was saved. Before a photo leaves this device, ICEPik makes a new, smaller copy of it. The original file, with the place and time it was taken and the phone or camera that took it, is never sent. What the picture shows is sent as it is: a face, a license plate, a house, a sign or the view from a window can identify you or someone else, or show where you stood. A report with photos also shows that whoever posted it has a saved account. Anyone who can see the report can see its photos, and can keep a copy that we can’t remove. When the report leaves the map, is disputed or is deleted, or you delete your account, its photos can no longer be viewed in ICEPik, and they are deleted from our storage within an hour. Photos pass through Vercel and are stored by Supabase until then, and aren’t kept on this device.

  Its note (`messages/en.notes.json`): `{"note": "Item of the terms and privacy notice, shown on the consent screen and in Settings. Part of the terms people agree to: the translation must keep every fact, condition, number and limit. <lead> is the bold lead-in; keep it in front of the sentence it introduces.", "screen": "consent", "tier": 1, "max": null, "placeholders": {}, "tags": ["lead"], "labelOf": null, "refersTo": []}`
- Terms of use, **changed** key `policy.terms.noIdentifying`. On `main`:

  > Don’t include names, home addresses or anything else that identifies a person. Descriptions are public and nobody checks them before they appear.

  New:

  > Don’t include names, home addresses, faces, license plates or anything else that identifies a person, in words or in photos. Descriptions and photos are public and nobody checks them before they appear.
- Privacy, **changed** key `policy.privacy.deleteAccount`. On `main`:

  > You can delete your account in Settings; a saved account asks for its password first. Your sightings stay on the map until they expire, with no link to you. “Clear this device” turns alerts off, removes saved places, the background and message choices and your profile emoji, and signs this device out.

  New:

  > You can delete your account in Settings; a saved account asks for its password first. Your sightings stay on the map until they expire, with no link to you, and their photos are deleted. “Clear this device” turns alerts off, removes saved places, the background and message choices and your profile emoji, and signs this device out.
- "What this device keeps" doesn't change: photos aren't kept on the device.

## How the one-hour rule and expiry are enforced

- **One hour:** `reserve_sighting_photo()` in the database, with the caller's session, reading
  `auth.users`, so no form, URL or server bug can skip it. The server action calls it before it
  stores any byte. The form only hides the button and shows when it will appear.
- **Up to 3, only right after posting, only by the poster:** the same function (`sighting_reporters`,
  the row lock, `unique (sighting_id, position)`).
- **Expiry and deletion:** the row policy on `sighting_photos` (`expires_at > now()`), read with the
  viewer's session before the server fetches any byte. The bucket has no policies, so there is no
  other way in. The file is deleted by `purge_expired_links()` (pg_cron, hourly), through
  `purge-photos`.

## Testing

**Phase 2, against the stand-ins** (`scripts/mock-supabase.mjs`, extended): posting stores the
sighting and who posted it; accounts get `created_at` and `email_confirmed_at`, and
`POST /__mock/age` makes one an hour older; `reserve_sighting_photo`, `photo_uploaded`,
`photo_upload_failed` and `photos_to_delete` follow the SQL; Storage upload, download and remove take
the secret key only; `sighting_photos` reads follow the row policy; `POST /__mock/expire` expires a
pin; `GET /__mock/photos` returns each stored object's length and its JPEG markers (never its bytes).

New `scripts/photo-flows.mjs`, on `/` and `/demo`:
- an anonymous account and a saved account minutes old see their line and no button, and a
  hand-made call is refused by the stand-in's database;
- a saved account an hour old adds 3 photos (JPEG with EXIF and GPS, PNG with an `eXIf` chunk, WebP
  with an EXIF chunk); every stored object has no APP1–APP15 or comment marker and is at most
  1600 px;
- a 4th photo and an 11 MB file are refused, and the category, counts, location, details and the
  other photos stay; an unknown file type and a HEIC file in Chromium get their messages;
- a hand-made upload of an original JPEG with GPS is stored without it; a PNG, a 2 MB JPEG or a
  2000 px JPEG are refused;
- a second visitor sees the photos on the card and in the viewer; after the pin expires, or its poster
  deletes it, the card shows no photos and a call for a photo answers `photoGone`; the next cleanup
  leaves no object;
- no photo id, sighting id or image byte in any request URL, `localStorage`, `sessionStorage`,
  IndexedDB, cookies or the server's output; the original file's bytes are never in a request.

The existing checks get the new states: `scripts/lib/app-states.mjs` (so `a11y-audit.mjs` and
`i18n/leftovers.mjs` cover them), `capture-layout.mjs`, and `glass-contrast.mjs` for any glass
surface used. Then `tsc`, `eslint`, `next build` and `scripts/i18n/check.mjs`. Test images are made
in a scratch folder outside the repo with ImageMagick and ffmpeg (already on this machine), plus a
small Node script that writes an EXIF block with GPS tags into a JPEG; the report lists them.

**Phase 3, on the demo project** (its keys are in this session's environment, never printed; the
real project and Vercel are never touched). First the owner runs the migration there, deploys
`purge-photos` to it, sets the two Vault secrets, and switches its CAPTCHA secret to Cloudflare's test
key for the window. Then, with a local build of `/demo`, and a second local build whose `/` points at
the demo project (the real map's code path):
1. a saved account made minutes ago: refused, by the form and by the database;
2. a saved account more than an hour old (made at the start of the window; tested again after 61
   minutes): allowed, 3 photos;
3. an anonymous account: refused;
4. a 4th photo and an 11 MB file: refused, the report kept;
5. a stored photo downloaded with the secret key and inspected (the marker walk and
   `identify -verbose`): no EXIF, GPS, XMP or camera data;
6. after the pin is expired with the secret key: the server action answers `photoGone`; the Storage
   address of the object, fetched with the publishable key and the test account's session (plain,
   `authenticated` and as a signed URL), fails both before and after; after `purge_expired_links()`
   runs, the object is gone;
7. a deleted pin: the same as 6.
Then the demo is put back: test accounts deleted, the bucket empty, `reset_demo()` run, and the
owner switches the CAPTCHA secret back.

## Files

New: `database/migrations/20261217_sighting_photos.sql`, `app/actions/photos.ts`, `lib/photos.ts`,
`lib/jpeg.ts`, `app/_components/photo-picker.tsx`, `app/_components/sighting-photos.tsx`,
`supabase/functions/purge-photos/index.ts`, `scripts/photo-flows.mjs`. Changed:
`database/icepik_schema.sql`, `database.types.ts`, `lib/supabase/admin.ts` (its comment: a third use),
`lib/errors.ts`, `lib/sightings.ts`, `app/_components/report-form.tsx`, `sighting-card.tsx`,
`map-app.tsx` (the notice after posting), `app/globals.css`, `messages/en.json`,
`messages/en.notes.json`, `scripts/mock-supabase.mjs`, `scripts/lib/app-states.mjs`,
`capture-layout.mjs`, `docs/database-handoff.md`,
`docs/TO-DO.md`, README.md. In the catch-up: `lib/features.ts` new, `next.config.ts` (passes
`NEXT_PUBLIC_FEATURES_FOR_CHECKS`, empty in production), `scripts/a11y-audit.mjs` (skip notice).
Not changed: `proxy.ts`, `package.json`, `policy.tsx` (as on `main`).

## Known gaps (to say plainly in the handoff)

- The picture itself can identify someone. The form asks, and nobody checks before it appears.
- A viewer can screenshot or save a photo; deleting it can't reach those copies.
- A report with photos shows that its poster has a saved account at least an hour old.
- Supabase's Storage logs record each object name with Vercel's IP address, and its database logs
  record the reporter's user id on the slot request, as they already do for posting.

## Questions for the owner

1. **People who can't add photos:** show one short line saying when they can (recommended, the texts
   above), or show nothing at all?
2. **"Created more than an hour ago":** count from when the account was **saved** with a username and
   password (recommended: an anonymous account from last week saved a minute ago still waits an hour)
   or from when the anonymous account was first made?
3. **`/demo`:** the same hour (recommended: the demo shows the real rule; a presenter saves an account
   an hour ahead), or a shorter wait on the demo only?
4. **Deleting the files:** the `purge-photos` Edge Function, called by the hourly cleanup, with its URL
   and a header secret in Vault (recommended: the secret key never enters the database), or `pg_net`
   calling the Storage API directly with the secret key kept in Vault (no function to deploy)? Both
   need `pg_net` turned on.
5. **How soon files go:** within the hour, like the reporter links (recommended), or a separate
   10-minute job for photos?
6. **Disputed reports:** hide their photos while the report is Disputed (recommended: a false report's
   photo, or a photo of the wrong person, comes down as soon as people dispute it)?
7. **Deleting an account:** also delete the photos of its active reports, while the reports stay
   (recommended: stores less)?
8. **HEIC:** no package, with a message in browsers that can't open HEIC (recommended), or add
   `libheif-js` with `'wasm-unsafe-eval'` in the CSP?
9. **Layout (approved 17 Dec 2026, with the restyle):** approve the photo row in the report form, the thumbnails on the card and the photo
   viewer as described, and re-recording the baseline for those new states only? On phones, is an
   "Add photos (optional)" row under "Add details (optional)" all right, even if the shortest phone
   (320 × 568) then scrolls by one row?
10. **Policy (approved 17 Dec 2026):** the texts under "Policy text", in with `POLICY_VERSION`
    "2026-12-17" in the same change that set `photos: true`.
11. **Reports list:** leave photos out of the list rows for now (recommended), as Figma shows them?
12. **Size:** 1600 px on the long side, JPEG, at most 900 KB: all right?
13. **Phase 3 setup:** please run the migration on the demo project, deploy `purge-photos` there with
    its secret, set the two Vault secrets, and switch the demo's CAPTCHA secret to Cloudflare's test
    key for the window. Should the photo migration stay on the demo afterwards (recommended: `/demo`
    needs it once this merges)? And could you check "Take Photo" in the picker on a real phone?
14. **Removing a photo by hand** (if someone reports one): a one-line SQL in the handoff that deletes
    its row (unreadable at once, file gone within the hour). Enough for now?
