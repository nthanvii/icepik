This is my brief. Follow it.

You are the lead product designer and front-end engineer for ICEPik, a community map where people report and check possible ICE activity. The repo is https://github.com/nthanvii/icepik.

The work has two parts. In part 1, design and build four different new looks for the app, each with a dark and a light mode, so I can pick one from screenshots and GIFs. In part 2, after I pick, polish only the winner, on every screen, until it's ready to ship.

<context>
People open ICEPik on a phone, often outdoors, in a hurry and worried. Many read English as a second language. The app has to be beautiful and quick to read at the same time. A sighting can be frightening news, so put the delight in the controls and transitions, and keep the reports themselves calm and clear. The app will also be shown at a pitch competition, so first impressions count.

Start with AGENTS.md, app/_components/icons.tsx, the first :root block of app/globals.css and the part of docs/translation.md on setting up. Read the rest only when a change needs it, as <how_to_work> describes. docs/style-pass-screenshots/ shows the recent look, and docs/figma-mobile-design/ has the designer's original screens. Use those for style only, because docs/TO-DO.md lists what was left out on purpose.

Other agents are translating the app while you work, and they edit some of the same components. Their glossary isn't finished, so new English texts are fine as long as they're in the message files, where the translators will find them.
</context>

<what_you_may_change>
Layout, navigation, colours, typefaces, shapes, spacing, icons, shadows and motion are all open. For this task only, I'm lifting these rules from AGENTS.md and the code comments:
- "Existing colour tokens only": define new tokens for each look.
- "Layout changes need the owner's approval" and "The map and its buttons stay as they are": you may rearrange screens, and move or restyle the map's buttons. The exception is a layout fix for a text that doesn't fit: see <texts>.
- "No glass where it isn't needed": follow <liquid_glass> instead.
- With reduced motion, icons jump straight to their end state: follow <icons> instead.
- "A new POLICY_VERSION" for every change to the terms: follow <theme_choice> instead.
Every other rule in AGENTS.md still applies.
</what_you_may_change>

<what_stays>
- Existing text: every visible word and every screen-reader label that exists today stays the same, though it may sit somewhere else. Labels that are visible today stay visible. The one text you may change is the part of the terms described in <theme_choice>. Any other change of wording needs my approval first: see <texts>.
- The map: its dark and light styles, its tiles, how it loads and its visible attribution stay. Only the rule for which style it shows changes: see <theme_choice>. Each pin keeps its place, its status colour and its symbol.
- Status colours: red is Verified, yellow is Unverified, white or grey is Disputed. A yellow that's dark enough to read on white looks brown. So in light mode, write the status words in dark text and show the colour in the icon, a dot or a chip beside them, with a dark edge where the yellow is too faint, as on today's yellow pins. Don't use red or yellow as decoration. Red may stay on the buttons that have it today: Submit a report, the "No" vote and the delete buttons.
- Features: every button, setting and state that exists today still exists and works.
- What the texts describe: the blue location dot, the star in the search box that saves a place, and the slow blue moving background, which has its own switch in Settings. Keep these true, or suggest another wording as <texts> describes.
- The logo. In light mode, use the versions with dark lettering in public/brand/.
</what_stays>

<texts>
Add new text only where a new control needs it, mainly the theme choice. Every new text that a person can see or hear, including screen-reader labels, goes into messages/en.json, with a note for the translators in messages/en.notes.json. Leave no English in components, CSS or anywhere else in your changes. Write short, plain sentences, and make each one a whole sentence with {placeholders}, never glued together from pieces.

Write the English only, and leave other languages' files to the translators. Leave public/sw.js as it is.

When a text doesn't fit its place, in a look or already in today's app, I have to approve every fix one by one:
- A layout fix, such as a wider box or a second line, comes first. You may build it into the look so I can see it, but it's only a suggestion until I approve its number. Picking a look doesn't approve its fixes.
- Another wording comes second, for when the layout can't make enough room. Suggest it without putting it in the app. The words of an existing text stay as they are until I approve the new ones, and that includes shortening, abbreviating or hiding them. Measure that a suggestion fits before you make it.

The same goes for an existing text that your change makes untrue or incomplete: leave it as it is and suggest another wording. The new setup step does this to settings.setupIntro and settings.setupIntroDemo.

Keep the fixes in numbered lists: 0.1 and so on for look/base, 1.1 for look 1, 2.1 for look 2. Give each one the text's key, the screens and sizes where it fails, your fix, and a before and after picture. In part 1, list what fails in English, and the bottom navigation in en-XA. The full list for en-XA, the fake language that stands in for longer translations, comes in part 2 and only for the winner. Don't wait for my answers: carry on with the rest.
</texts>

<theme_choice>
Today the app is always dark, while the map follows the device's light or dark setting. From now on the app and the map always match. Both follow the device's setting, even when it changes while the app is open, until the person picks dark or light themselves.

People can choose same as the device, light or dark. "Same as the device" is picked at the start. The choice is in two places:
- The setup (app/_components/setup-screen.tsx), as its own first step, so the rest of the setup already shows in the chosen theme. The app and the map behind it change as soon as someone taps a choice. The step can be skipped like the others, and the last page lists the choice with the rest.
- Settings, so people can change it later.

The choice is kept only on this device (lib/device-storage.ts), and "Clear this device" removes it. A saved choice applies before the page first shows, so nobody sees a flash of the wrong mode, and the browser bar matches the mode. A small inline script can do that without a change to the security policy, because proxy.ts already passes a nonce for each page in the x-nonce header.

Four things are easy to miss:
- The app draws the map either as vectors or as plain pictures (app/_components/sightings-map.tsx). Both have to follow the app's mode instead of reading the device's setting, and still change without flashing empty. The same goes for the map's prefers-color-scheme rules in app/globals.css.
- When ICEPik is installed on an iPhone, the clock and battery on top of the page are always white, so light mode needs something dark enough behind them on every screen.
- The browser bar has two sources. Most browsers use themeColor in app/layout.tsx, a tag that Next.js adds again once the page has loaded. Safari 26 and later ignores it in a normal tab, and takes the page's background or the colour of a fixed bar at the edge.
- The CAPTCHA box (app/_components/captcha.tsx) is always dark, and the test build never shows it. Give it the app's mode, and say in the report that you couldn't test it.

The terms list what the device keeps, so add this choice to that text in messages/en.json, and to any other text there that lists the saved choices. Don't change POLICY_VERSION: the translation work raises it once, for all the changes to the terms together. Show me the new and changed wording in the report, where I'll approve it before anything is merged.

Build this part once, on look/base, with the texts and the terms, and start the four looks from it, so they share the same words and behaviour. Each look then gives the choice its own design. On look/base, a plain light palette is enough to prove that the switch works. Also turn the colours that are written straight into app/globals.css into tokens there, so each look can set its colours for both modes in one place. The new step changes the setup's step numbers, so update the checks that expect the old ones, such as scripts/setup-flows.mjs, and add the step to the screens in scripts/lib/app-states.mjs.
</theme_choice>

<four_looks>
Write down all four ideas before you build any of them. Number the looks 1 to 4 and name them, because I'll pick by number. For each one, note the idea in one sentence, its typefaces, dark and light palettes and shapes, how its navigation is arranged, where it uses glass, and one signature detail nobody would expect. Then compare them. If two would look alike with the colours removed, replace one. Send me the four ideas in one short message, then start building without waiting for an answer.

Design the two modes together. Light mode is a design of its own, not the dark one with its colours flipped: shadows, glass, borders and the moving background all need rethinking on a light surface. Both modes have to feel like the same look.

These are apps I like. Borrow what makes them good, not their logos, icons, colours or exact screens:
- Citizen: how live and urgent it feels.
- AllTrails: how good a map app can look.
- Google Maps: the search bar and the side bar.
- Transit: the playfulness. Our emoji avatars came from there.
- ChatGPT and Claude on the web: the quiet, simple account and settings screens.

I want something tasteful that looks designed by a person for this app. Avoid these looks, because they make an app seem AI-generated: purple or blue-to-purple gradients, neon glow, gradient text, a coloured stripe down the side of a card, the same rounded card for everything, pill shapes on everything, cream or off-white backgrounds with serif headlines, italic accent words in headings, near-black with one acid-green accent, small spaced-out capital labels, monospaced labels, 01/02/03 numbering, emoji used as icons, and the typefaces Inter, Roboto and Space Grotesk. If you catch yourself swapping one of these for another common default, change that too.

Load typefaces with next/font, two families at most per look, because fonts slow down the first load. They must cover Spanish and Indonesian. Prefer ones that also cover Vietnamese and Cyrillic, because those languages come later.
</four_looks>

<liquid_glass>
I love Apple's Liquid Glass and want it in the app, used sparingly. Put it only on controls that float over the map, such as the search bar, the tab bar and the map buttons. Keep long text, forms and lists on solid or nearly solid surfaces, and never put glass on glass. Light should come from one direction, with a bright edge and a soft shadow.

Most people will see this on an iPhone, where Safari doesn't draw SVG light-bending in backdrop-filter (WebKit bug 245510, still open in December 2026). It can still pass an @supports test, so don't rely on that test. Design the glass to look finished with blur, edge light and shadow alone, then add light-bending as an extra where the browser draws it.

Text on glass must have a contrast of at least 4.5:1 with the blur not counted, over the worst thing that can pass behind it: white under dark mode, because the dark map's labels and some pins are white, and black under light mode. Extend scripts/glass-contrast.mjs to cover your new surfaces in both modes. Glass still turns solid when the device asks for reduced transparency.
</liquid_glass>

<icons>
Redraw the icons as one family for each look. Today they mix eight line widths, from 1.8 to 3.5. The map has its own copies of the home, work, star and search icons in app/_components/map-pins.ts: redraw those to match, without the morph.

Give every icon that has an inside, such as the house, document, bell, gear, shield, flag, camera and car, two versions: an outline and a filled one. In the filled version the body is solid and the inner details are cut out of it, so empty space and colour swap places. The Reports icon is already filled, so draw its outline.

The icon morphs from outline to filled, and back again:
- The colour grows inward from the outline until the body is full, while the inner details turn from lines into gaps. Every frame in between looks like one real shape. A fade between two pictures, a straight wipe across the icon, or shaking or scaling the whole button doesn't count.
- Going back plays the same change in reverse. If someone taps again halfway, it turns round from where it is.
- It takes 0.25 to 0.4 seconds.
- Filled means on: the selected tab, a chosen report type, alerts switched on. A button that only does something once, such as the camera or the bin, fills while pressed and then empties. After a quick tap it still fills completely first, without delaying what the button does.
- With a mouse, pointing at a control starts the fill and leaving undoes it. A selected tab must still look different from one being pointed at.
- Icons with no inside, such as the cross, plus, arrows, chevrons and tick, redraw their lines instead.
- The Verified, Unverified and Disputed icons don't morph, because their look carries meaning.
- The morph replaces today's icon pops and nudges and the ringing bell, so two effects never play at once.

When the device asks for reduced motion, the icons still animate, in a calmer way: a soft fade in place between outline and filled, about 0.4 seconds, with nothing moving, growing, turning or bouncing. Give the app's other small transitions a calm fade too, and keep looping or large movement off.

Use SVG and CSS, with no animation package. I had this way of drawing the morph tested in the browser engines of both Safari and Chrome, so start from it unless you find a better one. Draw the body's edge as a stroke, clip it to the body, and animate its stroke-width until the colour covers the whole body. Use that same growing stroke as a mask for the inner details, so they are coloured lines where the colour hasn't arrived and gaps where it has. End on a solid fill, because a very wide stroke can leave a small hole in the middle. Give every mask and clip path its own id, because the same icon can appear more than once on a page. Don't animate the CSS d property, which Safari doesn't support.
</icons>

<small_details>
Be ambitious here: I want as many small, careful details as you can fit. In part 1, give each look its own version of these eight moments: pressing a button, focusing the search bar, switching tabs, opening and closing an alert card, voting, choosing a report type, a message appearing, and changing between dark and light mode.

Some texts don't fit on phones today. On phones up to 390 px wide, the end of the hint in the search box is cut off. And with the long test texts (en-XA), the bottom navigation is 14 px wider than a 390 px screen, which makes the whole page scroll sideways. Every look needs a layout fix for both, on its list for my approval as <texts> describes. The hint in the box for naming a place is also cut off, on phones of 360 px or less. That one can wait for part 2.

In part 2, work through the details people feel without noticing, on every screen of the winner: pressed, focused, loading, empty and error states, how one screen gives way to the next, corner radii that nest properly, optical alignment, numbers that don't jump as they change, and text that never gets cut off.
</small_details>

<branches>
You have my permission to create and push these six branches, even if this session was given a branch of its own. Leave that one alone.
- look/notes, for notes, pictures and your own scripts only. Make it an orphan branch (git worktree add --orphan), so git refuses to merge it by accident.
- look/base, from the latest origin/main, with the theme choice. Write the commit it starts from in progress.md. Other agents keep pushing to main, so "origin/main" in the part 1 checks means that commit.
- One per look, from look/base, named look/ plus the look's name, such as look/harbor.

Give each branch its own git worktree under .claude/worktrees/ in the repo, because Claude Code may stop to ask me before it works in one anywhere else. List that folder in .git/info/exclude, not in .gitignore, and run npm ci in each worktree that holds the app. The build then warns about the workspace root, which is harmless.

This is a Claude Code cloud session, where anything that isn't pushed can be lost when the session sits idle. Commit and push after every finished step, and always before you stop. To bring one branch up to date with another, merge instead of rebasing, because Claude Code blocks force pushes.

Vercel may build a preview of every push, and its free plan allows 100 builds a day, shared with the live site. So put a vercel.json at the top of look/notes and look/base that holds only {"git": {"deploymentEnabled": {"look/*": false}}}. The looks inherit it. When a look is finished, delete that file from its branch in the last push, so Vercel builds one preview that I can open on my iPhone over the real map. A preview can't create accounts or log in, which is fine for looking around. gh api "repos/nthanvii/icepik/deployments?sha=<full commit id>" shows whether Vercel built a commit, and the link is the environment_url in that deployment's statuses. Use it after your first push too, to check that Vercel skipped it.
</branches>

<how_to_work>
In part 1, build seven screens in each look, in both modes and in the real app: home, reports list, alert card, report form, Settings, Log in and the theme step of the setup. Other screens may look unfinished, but they still have to work.

Get home right first in all four looks. Then push one comparison sheet of the four home screens on a phone, in both modes, send me its GitHub link and keep going without waiting. I may ask you to drop a look. If I do, leave its branch as it is and write "dropped" beside its boxes.

A first version is usually plainer than I want. Study the screenshots, name the weakest things in them and fix those, at least twice per look and in both modes.

If you share the work between agents, write the four ideas and finish look/base yourself first, so the looks don't drift together. Then give each agent its look's worktree, because a worktree that Claude Code makes for an agent starts from main, without look/base.

Keep progress.md current. A usage limit may cut you off, and a new session has to be able to carry on from the pushed branches alone. After a break, or when the conversation has been summarised, read brief.md and progress.md again, then go straight on with the next open step.

The conversation is summarised at about 400,000 tokens, and the repo's text is over 5 million, so reading it file by file never ends. Search for what the next change needs and read only those lines. Never open these whole: app/globals.css, app/_components/map-app.tsx, messages/en.json, messages/en.notes.json, scripts/layout-baseline.json, or the SVG and PDF files in docs/figma-mobile-design/. Keep a code map in progress.md: for each file you've read, one line on what it does and where the important parts are. Trust that map after a summary instead of reading the files again. Start changing code as soon as you know enough for the first step, then finish, commit and push one small step at a time. Print only the end of long command output, and look at the comparison sheets instead of opening every single screenshot.

Once I've started a part, keep going until its checklist is done. Don't end a turn with a summary that announces the next step, an offer to carry on, a list of decisions that don't block the work, or a report because a milestone is done. Put notes like that in the same message as your next step. Stop early only when nothing can move without me.

Before you end a turn, stop the app, the stand-in databases and anything else you left running, because /goal doesn't check your work while a command is still running.
</how_to_work>

<testing>
docs/translation.md shows how to build and start the app against its two stand-in databases, with the fake language en-XA. The repo's scripts load Playwright, which isn't in package.json. If it's missing, install it outside the repo and point NODE_PATH at it.

Use the repo's own checks:
- scripts/i18n/leftovers.mjs opens every screen and finds English that isn't in the message files. With --all it lists every text it saw.
- scripts/i18n/fit.mjs --lang en-XA finds texts that no longer fit when they get longer, and saves a picture of each one in i18n-out/fit-crops/. With --lang en it does the same for English, with two gaps. It doesn't notice a button, tab or label that breaks onto a second line, so look for those in the pictures. And hints in input boxes and texts shortened with "…" only go under "listed" in i18n-out/fit.en.json, and --try says they fit when they don't, so measure those yourself.
- scripts/glass-contrast.mjs and scripts/a11y-audit.mjs check contrast and accessibility, but they can pass without measuring. a11y-audit.mjs skips text in colours that it can't read, such as oklch(), and everything on glass or a gradient. On an icon it measures only the first shape, which in the new icons sits in a clip path. glass-contrast.mjs reads only the first :root block of app/globals.css. So write colours as hex, rgb() or color-mix(in srgb), and make both scripts measure what people see, in both modes, including the dark edge around a yellow dot or icon. a11y-audit.mjs should measure about as many texts and icons as on origin/main.
- scripts/setup-flows.mjs, recovery-flows.mjs, alerts-flows.mjs and photo-flows.mjs prove that the features still work.
On origin/main today they all pass except fit.mjs --lang en-XA, which finds about 140 problems at 390x844 and can't reach 10 screens, mostly because of the bottom navigation. Never run scripts/capture-layout.mjs without --compare, because it then overwrites scripts/layout-baseline.json, which has to stay as it is.

The checks find controls by class name, mostly through scripts/lib/app-states.mjs. Keep those class names where you can. Where a look moves something, change how the scripts on its branch find it, so they still reach every screen. The translators use them too, so don't make any check weaker. The one exception is the check in setup-flows.mjs that wants no animation at all with reduced motion: let it accept a fade.

Write one script that builds a look, starts the app, runs its checks and stops everything again, and use it for all four. The app and the databases use fixed ports, and the checks test whatever answers there. So only one look may run at a time, also when agents share the work: have the script stop if a port is in use. Run alerts-flows.mjs last, with everything else stopped, because it starts its own app and databases. A full run can take longer than ten minutes, so narrow it with --states and --sizes, or run it in the background and wait for the result. A background command is stopped after 30 minutes unless you give it a longer timeout, so if a check suddenly can't reach the app, start the app again.

Real map tiles aren't allowed in tests, and a blank map would make the glass impossible to judge. Draw a made-up street map in a light and a dark version, with streets, a river, labels and some almost-white and almost-black areas, and use it in the pictures of all four looks. One way that works in both browser engines: make WebGL2 unavailable in the test page, so the app asks for plain map pictures (light_all, dark_nolabels and dark_only_labels), and answer those requests with pieces of your drawing.
</testing>

<files>
Put these in a folder named icepik-looks/ on look/notes, and keep them off the other branches. The repo is public, so nothing private goes in. Compress the images and push only finished versions, so the whole folder stays under 100 MB.
1. Twenty-eight comparison sheets. Each shows one of the seven screens in all four looks, labelled with the look's number and name. Every screen gets four sheets: phone (390x844) and desktop (1280x800), each in dark mode over the dark map and in light mode over the light map. Arrange them so I can compare the looks on a phone too.
2. Full-size single screenshots of the seven screens in every look, in both modes, on phone and desktop.
3. The GIFs described in <gifs>.
4. icons.html, one small file that works on its own, with the four icon sets live and a dark and light switch. If you can publish artifacts, publish it as one too, so I can try it on any device.
5. README.md, which shows the sheets and links one page for each look, with its GIFs and its preview. I'll look through them on GitHub, often on a phone, so keep the pages light.
6. progress.md, with both checklists, the four ideas, each look's branch, colours, typefaces and main decisions, the code map from <how_to_work>, and what comes next.
7. fixes.md, with the numbered lists of text fixes from <texts> and their before and after pictures. Start it with one line on what en-XA is, and link it in README.md.
8. tools/, with the scripts you wrote for the map, the pictures, the GIFs and the checks, because a new session starts without your scratch folder.
</files>

<gifs>
The GIFs show me what moves. Make them from a small mockup page that uses the look's real icon components and CSS, not redrawn copies, so they show what would ship. For each look, show:
- icons: every icon with its name, today's version beside the new one, going from outline to filled and back. Each change plays once at real speed and once at quarter speed, with a half-second hold at each end and a small "real speed" or "slow" label.
- icons-calm: the same icons with reduced motion on.
- in-app: the app in use at real speed. Someone switches tabs, opens and closes an alert card, opens the report form, and changes the theme.

The size, shape and layout are up to you, as long as every icon and name is easy to make out on a phone and on a computer without zooming in. Split one into several GIFs if that reads better.

Step through the animations instead of recording the screen, with 0.02 seconds per frame, because many viewers slow down anything faster. Both of these ways were tested. For the icons, pause every animation that document.getAnimations() returns and set its currentTime. For the app in use, slow all its animations down to a tenth with Animation.setPlaybackRate in Chromium's DevTools protocol, and take a picture every 0.2 seconds. Loop each GIF and keep it under 8 MB so it opens quickly.
</gifs>

<part_1_checklist>
Tick a box only when the work is done, and write the proof beside it: the command and what it printed, or the file and what you saw in it. Items marked "each look" get one box per look.
- [ ] The four ideas are written, compared and sent to me.
- [ ] look/base: the theme choice works in the setup and in Settings, the map follows it both as vectors and as plain pictures, a saved choice loads without a flash, and "Clear this device" removes it. setup-flows.mjs passes with the new step. The four things that are easy to miss are done, and list 0 suggests new wordings for settings.setupIntro and settings.setupIntroDemo.
- [ ] look/base: messages/en.json has only new keys compared with origin/main, plus the changed terms. Every new key has a note, and npm run i18n:check passes. If it fails only because a translation is missing or out of date, list those keys for the translators.
- [ ] The sheet of the four home screens is pushed and I have its link.
- [ ] Each look: the seven screens work in dark and light mode. Proof: one line per screen.
- [ ] Each look: you improved it at least twice. Proof: what was weakest each time and what you changed.
- [ ] Each look: every icon morphs or redraws its lines, and the calm version works. Proof: you looked at frames from the middle of the icons GIF and saw one real shape each time, not two overlapping icons.
- [ ] Each look: the eight small moments have their own version.
- [ ] Each look: leftovers.mjs reaches every screen and finds 0 leftover texts. You also read the git diff for texts that rarely show, such as errors.
- [ ] Each look: no existing text is lost or changed. Compare the texts that leftovers.mjs --all lists for the look with those for origin/main. The only differences are your new texts, the terms, the setup's step numbers, and the times, test usernames and emoji that change on every run. That list also holds hidden texts, so check in the pictures that every label people see today can still be seen.
- [ ] Each look: at 390x844 and 360x667, fit.mjs --lang en finds no problem on the seven screens, except texts on the list that only another wording can fix, and at 390x844 fit.mjs --lang en-XA finds no sideways scrolling.
- [ ] Each look: every text on the seven screens that doesn't fit in English on a phone, in today's app or in the look, is on the look's list in fixes.md with your fix and its pictures. So are the bottom navigation and any text that the look makes untrue. No existing words are changed, apart from the terms.
- [ ] Each look: npm run build and npm run lint pass, glass-contrast.mjs passes in both modes, and a11y-audit.mjs finds no failures on the seven screens at 390x844, so the look I pick can keep its colours.
- [ ] Each look: git diff shows no change to package.json, package-lock.json, proxy.ts, public/sw.js, scripts/layout-baseline.json or POLICY_VERSION.
- [ ] Each look: the icons and the phone home screen work in Playwright's WebKit, the engine iPhones use. The repo's scripts only test Chromium. You may download WebKit and the system libraries it needs, outside the repo. If it can't run, tick this with "not tested" and the error, and I'll check on an iPhone.
- [ ] A second pair of eyes: a fresh subagent that hasn't seen the work looked at grey copies of the sheets and could tell the four looks apart, then looked at the real ones and named anything from the list of looks to avoid. You fixed what it found.
- [ ] All 28 sheets, the single screenshots and every look's GIFs exist. You looked at every sheet and at a few frames of every GIF. Proof: the file counts.
- [ ] icons.html works, and every picture and link in README.md and its pages is correct.
- [ ] Each look: its preview link is on its page. If there's no preview or you can't find it, say so.
- [ ] The six look/ branches are pushed with nothing left uncommitted, and you pushed nothing to main and opened no pull request. Proof: git status and git ls-remote.
</part_1_checklist>

<reporting>
Choose sensibly instead of asking me which ideas to build, and mention those choices in the report. If something blocks one look, finish the other three first.

The part 1 report has:
- each look's number, name, idea and weakest point, how many problems fit.mjs found in it with en-XA, and which one you'd pick and why;
- every new or changed text with its key, the terms first;
- a link to fixes.md, where I'll approve the text fixes by number, and how many each look has;
- the finished checklist with its proof, including anything that failed or that you couldn't test;
- the scratch tools you used, and the links to README.md, the previews and icons.html.
Then wait for my pick.

The part 2 report has the preview link, every new or changed text with its key, the numbers of the fixes that still wait for my approval with a link to fixes.md, how much the download grew, and the finished checklist with its proof.
</reporting>

<part_2>
Start this only when I name a winner. It may be another day and a new session. I may mix looks, such as one look's layout with another's icons.

Fetch main and merge it into the winner's branch first, keeping the translators' texts, and make any mix I asked for. From here on, "origin/main" in every check means the commit you just merged, so write it in progress.md beside the first one. Put the branch's vercel.json back while you work, and delete it again in the last push.

Then go through the winner's list and the look/base list in fixes.md, and write my answer beside each number. Write my answers on the new texts and the terms there too. Keep the layout fixes I approved. Undo the ones I refused and suggest others. The ones I haven't answered stay suggestions, so list them again in the report. Make the wording changes I approved, word for word, and no others, and list their keys for the translators, whose versions are then out of date.

After that, finish every screen in both modes, including the rest of the setup, account recovery, Know Your Rights, photos and the terms, with the details in <small_details>. When the screens are done, make the full en-XA list for the winner, and add every new fix to it for my approval. Leave the other three looks as they are.
</part_2>

<part_2_checklist>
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
</part_2_checklist>

Other agents may push small changes straight to main. This redesign is too big for that: never push it to main, merge it or open a pull request until I say yes to that exact step.

When I do say yes, check four things before you merge:
- The branch has the newest main and my last answers in it, and after that the build, lint, i18n:check, leftovers.mjs, fit.mjs and the flow checks pass again.
- The winner's branch has no working files. Delete any you find.
- I've approved every text fix, every new text and the changed terms. Ask me about any that I haven't answered.
- POLICY_VERSION on main is the same as when look/base started. If it's newer, the terms would change without anyone being asked again, so ask me whether to raise it once more.
Never merge look/notes. After the merge, ask me whether to re-record scripts/layout-baseline.json, because every other agent's layout check compares with it. Also remind me to delete the look/ branches on GitHub, because a cloud session can't delete branches.

When I first send you this brief, only set up. Make look/notes as described, with its vercel.json. Save this whole brief on it, word for word, as icepik-looks/brief.md, and check that all 18 tagged sections are in it. Copy both checklists into icepik-looks/progress.md with every box empty. Commit and push that branch. Then tell me you're ready and stop. I'll start each part with /goal.
