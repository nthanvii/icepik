# ICEPik

ICEPik is a map where immigrants in Philadelphia can view ICE sightings and report them anonymously. Other users can then help verify each report. We're building it because ICE alerts spread through family group chats today, and as one person we interviewed put it, "The group chat is fast, but it can't tell you if what someone saw is real."

**Live site:** https://icepik.vercel.app

---

## 1. Where does the code live?

On GitHub, in [nthanvii/icepik](https://github.com/nthanvii/icepik). Vercel deploys the live site from this repo's `main` branch. Juan works in a fork, [jmelv-git/icepik](https://github.com/jmelv-git/icepik), and sends changes back as pull requests. `main` on nthanvii/icepik is always the latest version.

It started as Vercel's Next.js and Supabase starter. We then used Claude Code to build our design mockup on top of it, and connected it to the Supabase database our backend developer designed.

- `app/_components/`: the screens, like the map, the report form and Settings. `setup-screen.tsx` is the setup that opens once after the terms are agreed, and again from Settings ("Open setup"): language, light or dark, account, location, saved places and alerts, one step at a time, in short pages, each with what can go wrong.
- `app/actions/sightings.ts`: posting, voting and deleting, which run on the server.
- `app/actions/recovery.ts` and `lib/supabase/admin.ts`: the password reset with a recovery key. Its screens are in `app/_components/account-recovery.tsx` and Settings.
- `lib/`: the Supabase clients and shared code.
- `database/icepik_schema.sql` and `docs/database-handoff.md`: the database and how to set it up.
- `database/migrations/`: upgrades for the live database that keep its data.
- `scripts/supabase-live-checks.mjs`: checks a scratch Supabase project behaves the way the accounts need.

## 2. Where does the data live, and what is stored there right now?

Everything is in Supabase, a database with user accounts built in. The tables and their access rules are in `database/icepik_schema.sql`, and `docs/database-handoff.md` explains them and the Supabase settings they need.

- **Accounts:** everyone gets an anonymous account when they first agree to the terms, with no name, email or phone number. Saving it adds a username and password. Supabase stores passwords in a scrambled form, so nobody can read them, including us. The three email accounts the team made while testing the starter are still there too.
- **Sightings:** each pin's location (rounded to about 100 m), street label, category, counts, description, times, and confirmation and dispute totals. Everyone can see a pin while it's on the map, at least 4 hours. Expired pins stay in the database so we can measure how accurate reports are, but the app can't read them.
- **Photos (on since 17 December 2026; `photos` in `lib/features.ts`; off on `/demo` until the demo project is set up, `demoPhotos`):** a saved account older than an hour can add up to 3 photos to a report it posts. The browser makes a new JPEG of each one, so the original file and its location and camera data never leave the phone. Each chosen photo opens large first, where a tap puts a black cover over a face or a license plate; the covers are painted into that JPEG, and only the covered copy is sent. They're kept in a private storage bucket that only the server can open, shown only while the pin is on the map and not Disputed, and deleted within an hour after that. `docs/database-handoff.md` ("Photos on reports") has the details.
- **Who posted or voted on a sighting:** kept in two private tables that only that person can read, and deleted within an hour after the pin expires.
- **Profiles:** how many sightings it has posted and votes it has cast in total.

Home and work places stay in the browser and never reach the database. So does whether the setup was finished or closed (`icepik.setup`, and `icepik.demo.setup` on `/demo`), so it opens by itself only once on each device. The map pictures come from CARTO and the address search from OpenStreetMap, and we don't store anything from them.

Where the browser has WebGL 2, the map is drawn from CARTO's vector map instead of its pictures, by MapLibre GL, which is bundled from npm like Leaflet. So the Content-Security-Policy's `connect-src` also allows `https://basemaps.cartocdn.com` and `https://tiles.basemaps.cartocdn.com`, for the map's style, tiles, fonts and icons (none of them carry the CARTO key). Without WebGL 2, or if CARTO's vector map can't be loaded, the map shows CARTO's pictures as before.

The site needs these environment variables, in Vercel and (all except the secret keys) in `.env.local` for `npm run dev`:

| Variable | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project's URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project's publishable key. The older `NEXT_PUBLIC_SUPABASE_ANON_KEY` works too. Never put the secret or `service_role` key here. |
| `NEXT_PUBLIC_CARTO_KEY` | CARTO's free basemap key, from https://carto.com/basemaps/apikey. Without it, every map picture reads "API KEY REQUIRED". |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Optional. ICEPik's Cloudflare Turnstile site key (`0x4AAAAAAGD9-RGFXV2Fys3x`) is built into `app/_components/captcha.tsx`, so leave this unset. Set it only to use a different widget. An empty value turns the check off, for local checks against `scripts/mock-supabase.mjs`; CAPTCHA is required in Supabase, so a production build stops with an error if it's set to an empty value. |
| `SUPABASE_SECRET_KEY` | Supabase's secret key (`sb_secret_…`), used only by the password reset in `app/actions/recovery.ts`, push alerts in `app/actions/push.ts`, photos in `app/actions/photos.ts` and description translation in `app/api/translate/route.ts`. It skips every database rule. Add it in Vercel to the **Production** environment only, with **Sensitive** turned on, never to Preview or Development, and never with a `NEXT_PUBLIC_` name. Never put the production key in `.env.local`: to try the reset locally, use a scratch project's URL and keys. Without the key, the reset says it isn't available, and the report form says photos can't be added here. |
| `GOOGLE_TRANSLATE_API_KEY` | The key for “Translate with Google”. Without it, a press says that translation isn't set up yet. Restrict this key to the Cloud Translation API. Set it in Vercel's **Production** environment only, with **Sensitive** turned on, never with a `NEXT_PUBLIC_` name. Everywhere else the server never uses Google's real address. |
| `DEMO_SUPABASE_SECRET_KEY` | Optional. The **demo** project's secret key, used by the demo's own password reset on `/demo` (`app/actions/recovery.ts`, through `createDemoAdminClient()` in `lib/supabase/admin.ts`), where any letters and numbers work as the recovery key, and by photos on `/demo` (`app/actions/photos.ts`). It skips every rule in the demo project, so treat it like `SUPABASE_SECRET_KEY`: Vercel's **Production** environment only, **Sensitive** on, never a `NEXT_PUBLIC_` name. It's only ever sent to the demo project's URL, and the demo's reset refuses to run if that URL is the real project's. Without it, the reset on `/demo` says it isn't set up, and `/demo` offers no photos. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | The public VAPID key for push alerts (see "Owner steps for push" in `docs/database-handoff.md`). Not secret. Without it, turning on alerts says they aren't available. |
| `TURNSTILE_SECRET_KEY` | The secret key of the same Turnstile widget that Supabase Auth's CAPTCHA uses, for the check before alerts are turned on (`lib/turnstile.ts`). Add it in Vercel's **Production** environment as type **Secret**, never with a `NEXT_PUBLIC_` name. Without it, every Vercel deployment refuses to turn on alerts; a local run (no `VERCEL_ENV`) skips the check, for the checks against `scripts/mock-supabase.mjs`. |
| `NEXT_PUBLIC_DEMO_SUPABASE_URL` | Optional. The URL of the separate Supabase project for the demo at `/demo`. |
| `NEXT_PUBLIC_DEMO_SUPABASE_PUBLISHABLE_KEY` | Optional. That demo project's publishable key (or `NEXT_PUBLIC_DEMO_SUPABASE_ANON_KEY`). Without the demo variables, `/demo` shows the map as "not connected". |

Vercel builds these values into the site, so after adding or changing one, redeploy (Deployments > ⋯ > Redeploy). A production build stops with an error if `NEXT_PUBLIC_CARTO_KEY` is missing, so the live map never shows "API KEY REQUIRED".

Anyone can copy the CARTO key from the page, and our free 5 million map tiles a month count across all our keys, so we use two keys:

- **Vercel's Production environment:** a key restricted in CARTO's dashboard to `icepik.vercel.app`. It shows blank map pictures anywhere else.
- **Vercel's Preview environment and `.env.local`:** a second key with no restriction, because preview addresses change with every branch and CARTO doesn't let one key list both `localhost` and public sites. Anyone who gets hold of it can use our tile quota, so we don't share it.

### Translating a sighting description

“Translate with Google” under a sighting shows the description in the app's language, translated by Google Translate through [Google Cloud Translation](https://cloud.google.com/translate), and “Show original” brings back the writer's words. `/demo` has no such button.

The browser asks ICEPik's own server (`app/api/translate/route.ts`), and only the server talks to Google. Google gets the description and the language, and nothing about the reader or the pin's place. The server reads the text from the sighting itself, never from the browser. A translation is saved without who asked for it, so the next reader gets it at once, and it's deleted within an hour after the sighting leaves the map.

Google translates 500,000 characters a month for free. ICEPik stops at **15,000 a day**, for all readers together. [The database handoff](docs/database-handoff.md#sighting-description-translation) has the details, the set-up, and how to switch it off (`descriptionTranslation` in `lib/features.ts`).

`node scripts/translate-flows.mjs` checks it with Playwright and Chromium. It starts its own stand-ins for Supabase and Google and needs no real keys. It also starts `next dev`, which changes `AGENTS.md`: don't commit that. `node scripts/demo-sql-check.mjs` runs its database part, with the rest of `database/`, on a throwaway Postgres.

### The security check (CAPTCHA)

Creating an account, logging in, saving an account, "Forgot password?", making a new recovery key and deleting a saved account show Cloudflare Turnstile's check, after the terms are agreed. The app sends its one-time token to Supabase, and Supabase checks it with Cloudflare. ICEPik's site key is built into `app/_components/captcha.tsx`, so there's nothing to set in Vercel. To turn it on, in this order:

1. In the Cloudflare dashboard (Turnstile → the ICEPik widget → Settings), make sure the hostnames include `icepik.vercel.app`. Copy the widget's **secret key**. Never paste it into the code, a chat or a pull request.
2. Make sure `NEXT_PUBLIC_TURNSTILE_SITE_KEY` isn't set in Vercel (it would replace the built-in key), deploy, and check in a private window that the check completes and a new anonymous user appears in Supabase (Authentication → Users). Until CAPTCHA is on, Supabase ignores the token.
3. Only then, in Supabase (Authentication → Attack Protection), turn on **Enable CAPTCHA protection**, choose **Turnstile by Cloudflare** and paste the secret key. Do the same in the demo project if `/demo` is set up.
4. Repeat the private-window check.

The check only works on the hostnames in the widget's list, so on a Vercel preview address or `npm run dev` it shows "The security check couldn't load" and no account can be created or logged into. Don't add those addresses to the production widget. To try sign-in locally, build with `NEXT_PUBLIC_TURNSTILE_SITE_KEY=` (empty, which turns the check off) against `scripts/mock-supabase.mjs` or a scratch Supabase project with CAPTCHA off. A production build stops if that variable is set to an empty value.

### The demo at `/demo`

`/demo` is the same app on a second Supabase project, with sample sightings and looser rules for verifying them: anyone can confirm or dispute a sighting from anywhere, and one confirmation marks it Verified. The real map and its database don't change, and a vote on `/demo` can't reach a real sighting. The page says it's a demo, and search engines are asked not to list it.

To set it up, follow the steps at the top of `database/icepik_demo_changes.sql`: create a second Supabase project, run `database/icepik_schema.sql` and then `database/icepik_demo_changes.sql` in its SQL Editor (the file stops unless you uncomment the line near its top that confirms this is the demo project), turn on every Authentication setting the real project has, CAPTCHA included with the same widget's secret key, add the two demo variables above in Vercel (and `DEMO_SUPABASE_SECRET_KEY`, for the demo's password reset), and redeploy.

On `/demo`, "Forgot password?" is a demo-only reset, so a presenter can show it without remembering a real key: any letters and numbers work as the recovery key, and the screen says so in a small note. It sets the new password for that username in the demo project only, shows a new key once and logs in. The real site always needs the account's real key and never shows the note. The demo opens on four sample sightings near City Hall, one Verified, two Unverified and one Disputed, wherever the presenter is. One vote changes a status: confirm an Unverified sample to make it Verified, then switch to dispute to make it Disputed. Before presenting, run `select public.reset_demo();` in the demo project's SQL Editor: it puts the samples back and clears everyone else's pins and votes. It also runs every night.

The demo keeps its session in its own cookie and its saved places under their own names in the browser, so a demo shown on a shared screen never shows the person's real places. "Clear this device" on either page signs out of both and clears both.

## 3. How does a change get from Claude Code to the live site?

1. We ask Claude Code to make a change in the code.
2. We check it at `localhost:3000` by running `npm run dev`, with the variables from section 2 in `.env.local`.
3. We commit the change to `main` on Juan's fork and open a pull request into nthanvii/icepik.
4. Someone in our Vercel team authorizes the pull request's preview build, a teammate reviews it, and it's merged into `main`.
5. Vercel sees the new commit on `main` and starts a new build on its own.
6. After about a minute the build shows **Ready** in Vercel, and the change is live at https://icepik.vercel.app.

## 4. What will we need to add to turn this into our team's app?

The first version is built:

- **Accounts:** the terms and privacy notice show first. While you read them, only ICEPik's own code for the map downloads in the background: no other service is contacted and no account is made. Agreeing creates an anonymous account, with no sign-up screen. People can save it with a username and password, log in on another phone, or delete it.
- **Recovery key:** saving an account shows a recovery key once (32 letters and numbers in 8 groups of 4), with Copy and a reminder to write it on paper or keep it in a password manager. Only a hash of it is stored. "Forgot password?" on Log in takes the username, the key and a new password, shows a new key once and logs in. Settings can make a new key (after the password), and a saved account without one is asked once, after logging in, to make one. On `/demo` the reset takes any letters and numbers as the key, says so on the screen, and changes only the demo project.
- **Profile picture:** the Settings button shows the account's picture in place of a gear, on the rail and beside the phone's search box. An account that isn't saved gets the classic grey silhouette. A saved account gets a pattern (an identicon) made in the browser from a salted SHA-256 hash of its random account id, never its username; the hash isn't stored, sent or logged. At the person's request it can be a random emoji instead, kept on the device only (`lib/avatar.ts`, `profile-avatar.tsx`). The button opens a menu with the account, the picture's choices and Settings' tabs, each opening Settings at that tab (`profile-menu.tsx`).
- **Settings sections:** Account (the account, its activity and recovery key), Places, Alerts (not on `/demo`), General (language, light or dark, distances, the moving background, keeping messages and the setup) and Privacy (terms, Clear this device, Delete my account), with the same icons and words everywhere (`settings-tabs.tsx`). On tablets and desktop Settings is a dialog of one fixed size with a sidebar in the app rail's colours (the profile, then a tab per section) beside the open section. On phones it is a page listing the sections, each with a line on where it stands ("Saved as …", "2 saved", "Alerts are off"), and each opens as a page with "All settings" to go back. Terms, Clear this device, Delete my account and Alerts open inside their section; Back returns to it.
- **One look across the app:** Know Your Rights and the setup are laid out as Settings is (`split-view.tsx` holds the sidebar tabs, the phone list and "back" that the three share). Know Your Rights' groups are tabs in the sidebar on tablets and desktop and a list on phones, and the privacy warning heads every group, above its links. The setup's steps run down the sidebar, with a tick on each one done. Everywhere, icons sit in the same rounded-square chips (Settings' sections, the report form's "What did you see?", the status of each report), rows sit on cards, switches sit on cards, and a page's heading and the line under it look the same.
- **Live map:** it opens on the whole country and, once you share your location, flies to your city. A new sighting shows up for everyone within a few seconds, without a refresh. Each pin shows whether it's verified, unverified or disputed, how many people confirmed or disputed it, and how long ago it was posted. Pins leave the map after 4 hours, and each confirmation keeps one there for at least 2 more hours.
- **Posting:** place the pin on the map, or search for a place and tap "Submit a report" to start there, then choose what you saw. The pin snaps to the nearest spot on land within 200 m of a road or footpath, so it can't land in water or deep in the woods, and only in the places ICE works (section 6); nothing is sent until "Post sighting". The counts, street names and details are optional, and the street names are suggested for you. If someone already reported a sighting nearby, the form offers to confirm it instead.
- **"Are they still there?":** people within 1 km can confirm or dispute a sighting.
- **Languages:** English, Spanish and Indonesian. ICEPik follows the browser's language, and shows English for every other one, until the person picks a language in the setup or in Settings. The choice is saved on the device only. A press on “Translate with Google” sends the language to our server and to Google.
- **Miles or kilometers:** distances follow the app's language until the person picks one in Settings. The choice stays on the device.
- **Home and work:** saved on the device only, with the number of sightings within 1 mile (1.6 km) of each. With a place shown in the search box, "Set on map" puts the pin there and waits for "Save" (a tap moves it), and "Add a place" opens the name form there. On a shared phone, "Clear this device" in Settings deletes them and signs out.
- **Know Your Rights:** links to legal resources, in four groups (for everyone, legal help if you need it, reporting abuse, and specific situations), each saying who runs it, what it offers and what happens to your information there.

Before we launch it, we need to:

- run `scripts/supabase-live-checks.mjs` against a scratch Supabase project, before upgrading the live database or merging the recovery-key changes, and stop unless every check passes;
- finish the Supabase setup: the live project was started over with the new schema (it had no real users), so it needs no migration; turn on the dashboard settings in `docs/database-handoff.md` if any aren't yet, with CAPTCHA last, after checking in a private window that the Turnstile check completes;
- add the two CARTO keys to Vercel (see section 2) before the map change is merged. Until then, production builds stop with an error. The keys are free for non-commercial use up to 5 million map tiles a month, and a visit uses about 12 to 90. Above that, CARTO may block the map without notice, so before a wider launch we'll ask support-basemaps@carto.com to raise the limit, which it normally does for free for non-commercial use. CARTO can also withdraw free keys without notice;
- add a rate limit in Vercel's firewall;
- test the handoff's "Done when" list on two real phones;
- have someone review the terms and privacy text, which is a draft.

Still to add:

- **Photos and videos:** a place to store them (Supabase Storage). Before storing a photo, we'll remove the hidden data inside it that can show where it was taken and on what phone.
- **A short tutorial** on the first visit.
- **A legend** that explains the pin colors.
- **Nearby alerts:** push notifications for new sightings near your saved places (at most 5) or, if you choose, near where you last opened ICEPik, within 1, 2 or 5 miles (1 by default). One complaint about the Citizen app was getting alerts from the other side of the country. The server side is built: the `push_subscriptions` table keeps only each phone's push endpoint and the ~2.2 km squares around its places, with no user id, and forgets it 30 days after the app was last opened; the `push_vapid_tokens` table keeps one signed token per push service (never the private key), shared by every run of the sender, because Apple asks senders not to make a new one more than once an hour; a daily `pg_cron` job (`purge-push-subscriptions`) clears expired rows; and the sender, the `push-sightings` Edge Function, encrypts and signs each alert itself with WebCrypto and sends it to the phones watching that square. Every push is shown, with its real distance from the nearest watched place, because browsers require a visible notification for each push. The squares decide who gets an alert, so some alerts are a little farther away than the chosen distance (up to about 4 miles at 1 mile). The phone side is built: the service worker (`public/sw.js`) and Settings → Alerts, with a location warning the person confirms first, notifications that show only the kind of sighting by default, and an option to show the place and distance. Still to do: the owner's device check on a real iPhone (Home Screen app) and Android phone. Owner steps (VAPID keys, two Vercel variables, the migration and its check, then the sender's secrets, deploy and webhook) are in `docs/database-handoff.md` under "Owner steps for push" and "The sender".
- **Reporting harmful posts:** for now, an admin deletes them in Supabase's Table Editor. A report button needs a new table.

Comments are out of scope for this version, as our PRD says.

## 5. Diagram

```mermaid
flowchart LR
    U[Person on a phone or laptop] -->|opens the site, sends posts and votes| V[Vercel<br/>runs the live site]
    U -->|account, pins and live updates| S[Supabase<br/>accounts and database]
    V -->|saves posts and votes| S
    U -->|map pictures| M[CARTO]
    V -->|address search| O[OpenStreetMap]
    CC[Claude Code] -->|commits to main| F[GitHub<br/>Juan's fork]
    F -->|pull request| G[GitHub<br/>nthanvii/icepik]
    G -->|a merge into main starts a build| V
```

Posting, voting on and deleting sightings go through Vercel, so Supabase sees Vercel's IP address for them instead of the person's. Address searches and street-name suggestions go through Vercel too. Signing in, loading pins and loading map pictures go straight from the browser, so Supabase and CARTO see the person's IP address for those.

## 6. Where pins can go

New pins only go where ICE works: the 50 states, DC, Puerto Rico, the U.S. Virgin Islands, Guam and the Northern Mariana Islands. Anywhere else, the app says "Pins can't go here" and places nothing, and the server refuses a sighting posted there. Pins already on the map aren't changed. We checked this in November 2026:

- **That list is the "United States" in immigration law** ([8 U.S.C. 1101(a)(38)](https://www.law.cornell.edu/uscode/text/8/1101)), and ICE's field offices cover every place on it (ICE's [field office list](https://www.ice.gov/contact/ero), updated September 2026). ICE made arrests in every state, DC and Puerto Rico in 2024, 2025 and 2026, and in 2026 also in Guam, Saipan and St. Croix.
- **No state can keep ICE out.** Sanctuary laws only stop state and local police from helping ICE. Courts blocked California's mask ban for federal agents (February 2026) and its agent-ID law (Ninth Circuit, October 2026). Sanctuary states such as California, Illinois, Minnesota and New York had some of the largest operations. Tribal reservations are included too, though some tribes contest ICE entering.
- **Left out:** American Samoa and Swains Island (they run their own immigration system and ICE has no office there; set `INCLUDE_AMERICAN_SAMOA` in `lib/service-area-shape.ts` to `true` if that changes), the uninhabited minor islands (Wake, Midway and others), the base at Guantanamo Bay (in Cuba and closed to the public, though ICE detains people there), and every other country. ICE has investigators in about 50 countries, China included, but they work with local police there and don't make arrests.
- Many agents people report as ICE are Border Patrol or CBP, part of the same department. They work in the same places, so the same area fits.

The map stays on these places too. Some of them always show in the middle of the part of the map you can see (not under the panel or a card): drag out to sea or across a border, and the map glides back until some of the U.S. is there again. That works at every zoom, down to a small island like Guam. The address search only finds places there, and "Show where I am" says so instead of moving the map when you're somewhere else. To reach Guam or Puerto Rico from the mainland, search for a place there.

The outline is `lib/service-area.json`: OpenStreetMap's outline of the United States, which reaches 12 nautical miles out to sea so ports and piers are inside, simplified so no border moves more than 25 m. It's about 95 KB gzipped, and the browser loads it in the background while the terms are read, or once the map has started, not with the page. Data © OpenStreetMap contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/). To rebuild it, download `https://polygons.openstreetmap.fr/get_geojson.py?id=148838&params=0` as `osm-148838.geojson`, then run:

```bash
npx mapshaper@0.6.102 osm-148838.geojson -explode -each "$(cat scripts/service-area-pieces.txt)" -filter 'group != "drop"' -split group -dissolve target=* -simplify dp interval=25 keep-shapes -o format=topojson quantization=2000000 target=* lib/service-area.json
```

---

## Screenshots

**Sign-up page on the live site, with the web address showing**
![Sign up page](screenshots/template-sign-up.webp)

**The page we see after logging in**
![Logged in page](screenshots/template-protected-page.webp)

**Our users in Supabase, under Authentication > Users**
![Supabase users](screenshots/supabase-auth-users.webp)

**Vercel showing the deployment is Ready**
![Vercel Ready](screenshots/vercel-project-overview.webp)

**Before our Claude Code changes:** the site was the Next.js Supabase Starter.
![Before](screenshots/template-home.webp)

**After:** it's the ICEPik map, at https://icepik.vercel.app.
![After](screenshots/icepik-map-home.webp)

---

## License

MIT. See [LICENSE](LICENSE). The font Outfit (`app/fonts/`) is under the [SIL Open Font License](app/fonts/OFL.txt). `lib/service-area.json` is OpenStreetMap data, © OpenStreetMap contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/).
