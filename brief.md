# The brief

This is the owner's brief, copied word for word. It holds both parts of the work.

---

This is my brief. Follow it.

You are a senior product designer and front-end engineer. Remove the clutter from the interface of ICEPik, a community map where people report and check possible ICE activity. The repo is https://github.com/nthanvii/icepik. Use the guidelines in <deslop_skill> as your reason for every change.

The work has two parts. In part 1, build a quick prototype that shows every change you suggest, then stop so I can review it. In part 2, polish only what I approved.

<deslop_skill>
Apply these rules to every UI you build or change. To clean up an existing screen, check it against each section, fix each violation, then delete more.

If the project's own design rules conflict with these, follow the project.

## Text

- Delete all text the user can act without. Don't over-explain, especially with sublabels.
- Use words customers understand, with one term per concept on every surface. Don't leak codebase details or tech jargon into the UI.
- Put helpful but secondary explanations in tooltips, not directly on the page as sublabels or walls of text.
- Show each fact once per page.
- HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.
- Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.
- Buttons name the exact action ("Create X", not "Submit").
- No eyebrow labels, zero-padded numbering ("01", "02"), or all caps.
- Never join words with separator characters (`word · word`, `a | b`). Use a layout that fits the content.

## Less UI

- Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.
- Delete low-value data: unnecessary counts or timestamps, KPI tiles, and share bars, unless the user can act on them.
- Use the fewest borders possible, and never nest them.
- Never use a colored left border as an accent.
- Use a badge only for an exception the user must notice, never for the default case or plain metadata.
- Use color only for meaning.
- No glows, gradients, pulsing dots, or decorative icons.
- Never use sparkle icons (such as `IconSparkles`). Pick an icon that matches the meaning.
- Hide a section that doesn't apply. Show an empty state with a CTA only when the user can add the missing data.

## Layout

- Use the proximity principle in all designs: related items sit close together, and larger gaps between groups give the page visual breaks.
- Put each control next to the thing it changes.
- Keep the main content above the fold on a 14-inch laptop, and check narrow widths.
- Give each view one dominant element.
- Use the project's shared page container if it has one. Inside it, use the available width before wrapping or truncating, and don't add extra max widths to text.
- Align items exactly, and give sibling controls the same size.
- No layout shift: reserve space for loading, hover, and selected states, and never change font weight on selection.

## Behavior

- Make the full row clickable, with a cue that is visible before hover.
- Show a summary first, and cap long lists with "Show more".
- Use one skeleton that matches the final layout. Never chain skeletons or flash an empty state while loading.
- Use one filled primary button per view.
- Never nest modals. Find or propose a different mechanism.
- Keep tabs and filters in the URL so views are shareable and survive a refresh.

## Consistency

- Reuse the existing component, and apply each change to all sibling pages.
- Keep pages simple but not bland, with one strong visual anchor.
- Show logos instead of words whenever possible for brands, dependencies, and integrations.
- Use monospace only for literal machine text (code, commands, IDs). Dropdown and menu options use the body font.
- Draw charts with straight lines and square marks. Always show isolated points.

## Process

- For a large redesign, draw about 3 structurally different options in a design tool (Paper, Figma, Subframe) if one is available, then wait for a choice before coding.
- Study Mobbin or an alternative to find inspiration and best practices.
- Critique your own screen, then delete more, before showing it.
- When removing UI, clean up any obsolete plumbing and zombie code.
</deslop_skill>

<context>
People open ICEPik on a phone, often outdoors, in a hurry and worried. Many read English as a second language. Less on the screen helps them, but a missing warning can hurt them. The app will also be shown at a pitch in February.

I turned down four new looks on 22 December and kept today's style, which is now on main: the floating tab bar, light and dark mode and the animated icons. So this is a clean-up of that style. Keep its colours, typeface, shapes and motion.

Other agents are translating the app and may push to main while you work. Every reworded text has to be translated again, so suggest deleting or moving a text before you suggest rewording it.
</context>

<rules_that_win>
Where instructions conflict, follow this brief first, then AGENTS.md, then the skill. Every rule in AGENTS.md still applies, with one exception for the prototype: you may build layout changes there before I approve them, because I need to see them.

Leave out these parts of the skill:
- Tabs and filters in the URL. ICEPik keeps what people look at out of the address bar and the browser history.
- The whole Process section except its last two lines. I've already chosen the style.
- Logos instead of words, and any other change that needs a new feature, image or package.
</rules_that_win>

<approval>
Every change needs my explicit approval. A change in the prototype is only a suggestion until I approve its number.

Give each change a number inside its group, such as 2.3:
1. Home and map
2. Reports and search
3. Alert card and photos
4. Report form
5. Settings, all tabs
6. Account screens: log in, save account, reset password, recovery key
7. Terms screen and setup
8. Know Your Rights
9. The same change on several screens

For each number, write down:
- What changes, in one plain sentence, and its kind: delete, move, reword, layout or style.
- The skill rule it follows, quoted word for word.
- Where today's screen breaks that rule: the screen, and the text's key or the component.
- What someone could lose by it, or "nothing" if you checked and found nothing.
- A before and after picture on a phone.
- For a text, the old and new wording in full.

If you can't quote a rule that the screen really breaks, leave that part alone. A matching rule isn't enough by itself either: suggest the change only if the screen gets easier to use. A short list of changes that matter is better than a long one.

Read my answers like this:
- "Reports: all yes, except 2.3" approves every number in that group except 2.3, which is rejected.
- A number or group I don't mention is still open. Silence is not approval.
- General praise, such as "looks good", approves nothing. Ask me which groups I mean.
- If I ask for a change to a number, make it and show me that number again.
</approval>

<leave_alone>
I want these as they are, even where the skill says otherwise, so don't list changes to them:
- The slow blue moving background.
- The glass on the controls that float over the map.
- The icons in menus, tabs and report types, and how they animate.
- The count tiles: "This area" in Reports and "Your activity" in Account.
- The map, its pins and its attribution.
- The status colours: red is Verified, yellow is Unverified, white or grey is Disputed. This includes the coloured outlines of alert cards and report rows, because the colour has a meaning.
- The logo.
Everything a person can do today must still be possible, and as easy to find.
</leave_alone>

<safety_text>
Some text looks like clutter but protects people. It stays word for word, on the page and at the moment it's needed. Don't delete it, shorten it, fold it away or put it in a tooltip, and don't show other wording in the prototype. It covers:
- What alerts, location, photos, accounts and links to other sites can reveal, and to whom.
- Warnings before posting, such as covering faces and license plates, leaving names and house numbers out, and posting after leaving the area.
- What gets lost for good, such as an account, a recovery key or saved places.
- The terms, and all legal information in Know Your Rights.
If you're not sure whether a text belongs here, treat it as safety text.

You may suggest clearer wording for safety text. Give each suggestion a number marked "safety text, not built", with the old and new wording side by side and one line on why no fact or warning is lost. A change to the terms also needs a new POLICY_VERSION, so say that beside it.

A harmless note that is repeated isn't safety text. For example, Settings > General says "Your choice stays on this device" three times.
</safety_text>

<where_to_start>
I saw these on main at commit 475ecf2. Check each one yourself, then look for more on every screen:
- Settings > Alerts is a page that says "Alerts are off." above a button called "Alerts", which opens the real page.
- Settings > General repeats the same note three times.
- Many lines are joined with "·", such as "Verified · 7 min ago". These are single message texts, so changing one is a rewording.
- Many inputs have a second line under them. Some of those lines prevent an error, such as the password rules. For those, suggest where the help should appear instead, and say what happens if someone misses it.
- Several pages open with a sentence that repeats the page's title.
Tooltips need care: a phone has no hover, and most people here use a phone. If you move a text into one, it has to open with a tap, work with a keyboard and a screen reader, and use what the app already has.
</where_to_start>

<part_1_prototype>
1. Tell me your plan in two sentences, then start.
2. Take pictures of every screen on main, on phone (390x844) and desktop (1280x800), in light and dark. These are the "before" pictures.
3. Go through every screen against the skill and write the numbered list.
4. Build the list into the real app on the branch deslop/prototype. Build it quickly: a rough edge is fine, a broken control isn't. Make one commit per number, with the number at the start of its message, so a rejected one can be taken out alone. If one number depends on another, say so in the list.
5. Look at the new pictures in all four versions. Then look for what is still cluttered, and for anything that now looks bare, confusing or uneven. Fix that once.
6. Run the build, lint and npm run i18n:check, and open every screen once.
7. Publish the review page and the preview, then stop and wait for me.

The prototype shows deleted, moved and reworded text as you suggest it. New and changed text goes into messages/en.json, with a note in messages/en.notes.json. Leave keys that are no longer used in the files until I've approved the change.
</part_1_prototype>

<part_2_polish>
Start when I've answered. First repeat my decisions as three short lists: approved, rejected and still open. Then carry on.
- Rejected: take it out, and compare the screen with the "before" pictures to prove that it's back exactly as it was.
- Approved: finish it on every screen where it applies, in both modes and at 360, 390, 768 and 1280 px wide. Check spacing, alignment, pressed, focused, loading, empty and error states, and that nothing jumps or gets cut off. Then remove the code, styles and message keys it leaves unused.
- Open: leave it as it is in the prototype and ask me about it at the end.
If the polish needs a change I haven't seen, give it a new number and ask me. Don't add it quietly.

Then run all the repo's checks: build, lint, i18n:check, leftovers.mjs, fit.mjs in English and en-XA, glass-contrast.mjs, a11y-audit.mjs, and the setup, recovery, alerts and photo flows. Run them on main too, so you know which problems are new. Where a check looks for something you moved, update how it finds it, without making the check weaker. Never run scripts/capture-layout.mjs without --compare, because it overwrites the baseline.

Nothing goes to main, by merge or push, until I say yes to exactly that. Before you ask, every number has to be approved or taken out, and the latest main merged in.
</part_2_polish>

<branches_and_files>
You may create and push two branches:
- deslop/prototype, from the latest origin/main, for the app.
- deslop/notes, an orphan branch, for the review page, pictures, progress.md, your scripts and a copy of this brief. None of these go on the other branch.

This is a cloud session, so anything that isn't pushed can be lost. Commit and push after every finished step. Keep progress.md current, so a new session can carry on from the branches alone: the numbered list with each decision, what's done and what comes next.

The branch look/notes has tools from the redesign that you can copy to deslop/notes, in icepik-looks/tools/. run-look.sh builds and starts the app against its stand-in databases and stops everything again. all-states.mjs takes a picture of every screen over a made-up map, sheet.py puts pictures side by side, and compare-texts.mjs compares the texts of two versions. The first lines of each file say how to use it. progress.md there has a map of the code. It was written before the latest merge, so check what you rely on.

Search the big files instead of opening them whole: app/globals.css, app/_components/map-app.tsx, messages/en.json and messages/en.notes.json.

Vercel builds every push and allows 100 builds a day, shared with the live site. Put a vercel.json with only {"git": {"deploymentEnabled": {"deslop/*": false}}} on both branches from the first push. Delete it from deslop/prototype in the last push of each part, so I get one preview to open on my phone.
</branches_and_files>

<review_page>
I review on GitHub, often on a phone. Make REVIEW.md on deslop/notes, with one section per group in the order above. Each number gets its before and after side by side in one picture, its quoted rule and its few lines. Put the change that helps most first in each group. Compress the pictures.

End your message in part 1 with the link to the page, the preview link, how many changes each group has, and the three numbers you're least sure about. Then ask for my answer by group.
</review_page>

<how_to_work>
Within a part, keep going until it's finished. Don't stop for a milestone, to announce the next step or to offer to continue. The stops I want are the end of part 1, the end of part 2, and anything that can't move without me. While you work, send a short update when you start a new group.

In your reports, name everything you changed, and anything that failed, that you assumed or that you couldn't test.
</how_to_work>
