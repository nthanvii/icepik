// The four lists. Text from reports only ever becomes text on the page, and a
// photo is fetched when somebody asks to see it.
import { answer, hideReport, lift, restore, seeAccount } from "./actions.js";
import { h } from "./dom.js";
import { ask, focusOn, Gone, photoUrl, say, session, show, used } from "./session.js";
import { T } from "./texts.js";

// What the latest answer said about the others, for the list of views.
export let latest = { here: [], waits: false, left: {} };
let wanted = 0;

// --- Times --------------------------------------------------------------
const day = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric" });
const moment = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
function hourOf(iso) {
  const at = new Date(iso);
  const when = T.around(at.getHours());
  return at.toDateString() === new Date().toDateString() ? when : T.onDay(when, day.format(at));
}
const age = (minutes) => (minutes < 1 ? T.justNow : minutes < 60 ? T.minutesAgo(minutes) : T.hoursAgo(Math.floor(minutes / 60)));

// --- One report ---------------------------------------------------------
let cards = 0;

export function photos(report, about) {
  if (!report.photos.length) return null;
  const box = h("div", { class: "photos", tabindex: "-1" });
  let busy = false;
  const button = h(
    "button",
    {
      type: "button",
      "aria-describedby": about,
      onclick: () =>
        run(async () => {
          if (busy) return;
          busy = true;
          try {
            const images = [];
            for (const [i, handle] of report.photos.entries()) {
              const said = await ask({ op: "photo", photo: handle });
              if (!button.isConnected) return;
              if (!said.ok) return say(said.code === "gone" ? T.photoGone : T.unreachable);
              used();
              images.push(h("img", { src: photoUrl(said.photo), alt: T.photoAlt(i + 1, report.photos.length) }));
            }
            box.append(...images);
            button.remove();
            focusOn(box);
          } finally {
            busy = false;
          }
        }),
    },
    report.photos.length === 1 ? T.showPhoto : T.showPhotos,
  );
  box.append(button);
  return box;
}

// The button under a report's text, and in its place then what Google makes of
// it. The original stays above. about: the id of what it belongs to.
export function translation(handle, about) {
  const box = h("div", { class: "translation", tabindex: "-1" });
  let busy = false;
  const button = h(
    "button",
    {
      type: "button",
      class: "link",
      "aria-describedby": about,
      onclick: () =>
        run(async () => {
          if (busy) return;
          busy = true;
          button.setAttribute("aria-disabled", "true");
          say(T.pleaseWait);
          try {
            const said = await ask({ op: "translate", text: handle });
            // Something else is shown by now: thrown away.
            if (!button.isConnected) return;
            if (!said.ok) return say(T.notTranslated[said.code] ?? T.notTranslated.failed);
            used();
            say();
            if (said.text === null) box.append(h("p", { class: "note" }, T.alreadyEnglish));
            else box.append(h("p", { class: "quote", lang: "en" }, T.quoted(said.text)), h("div", { class: "source" }, googleBadge(), disclaimer()));
            button.remove();
            focusOn(box);
          } finally {
            busy = false;
            button.removeAttribute("aria-disabled");
          }
        }),
    },
    T.translate,
  );
  box.append(button);
  return box;
}

// Google's rules: beside every translation, unaltered, linking to its site
// (public/google-translate/README.md in the app).
function googleBadge() {
  const files = (colour) => ["", "@2x", "@3x"].map((size, i) => `/google-translate/${colour}-regular${size}.png ${i + 1}x`).join(", ");
  return h(
    "a",
    { href: "http://translate.google.com", target: "_blank", rel: "noreferrer", class: "badge" },
    h(
      "picture",
      {},
      h("source", { srcset: files("color"), media: "(prefers-color-scheme: light)" }),
      h("img", { src: "/google-translate/white-regular.png", srcset: files("white"), width: 176, height: 16, alt: T.googleBadge }),
    ),
    h("span", { class: "sr-only" }, ` ${T.opensNewTab}`),
  );
}

// Google's rules want its disclaimer on every site with its translations. It
// opens with a press, not as a tooltip: phones have no pointer to hover with,
// and Esc, which closes a tooltip, is one of the emergency keys here.
const disclaimer = () => h("details", {}, h("summary", {}, T.aboutTranslation), h("p", { class: "note" }, T.googleDisclaimer));

// lines: what a list adds under the report. buttons: given the id of the
// card's heading, the things that can be done with it. brief: only what was
// judged, without the votes and numbers.
export function card(report, { marks = [], lines = [], buttons = () => [], brief = false } = {}) {
  const id = `report-${++cards}`;
  const title = [T.kinds[report.kind], report.place, age(report.minutes), ...marks].filter(Boolean).join(" · ");
  const labels = [report.status === "disputed" && T.disputed, report.same_text && T.sameText, report.status === "verified" && T.verified].filter(Boolean);
  const facts = [
    ...(labels.length ? labels : [T.unverified]).map((label) => h("strong", { class: "label" }, label)),
    T.votes(report.yes, report.no),
    report.photos.length > 0 && T.photoCount(report.photos.length),
    report.needs_second && T.needsSecond,
  ].filter(Boolean);
  const counts = [report.agents !== null && T.agents(report.agents), report.vehicles !== null && T.vehicles(report.vehicles)].filter(Boolean);
  const actions = buttons(id).filter(Boolean);
  return h(
    "article",
    { class: "report", "aria-labelledby": id },
    h("h3", { id }, title),
    !brief && h("p", { class: "facts" }, facts.flatMap((fact, i) => (i ? [" · ", fact] : [fact]))),
    !brief && counts.length > 0 && h("p", { class: "note" }, counts.join(" · ")),
    report.text !== null && h("p", { class: "quote" }, T.quoted(report.text)),
    report.text !== null && translation(report.handle, id),
    !brief && report.taken_off && report.text === null && h("p", { class: "note" }, T.takenOff),
    lines.filter(Boolean).map((line) => h("p", {}, line)),
    photos(report, id),
    actions.length > 0 && h("div", { class: "actions" }, actions),
  );
}

// --- The list of views ---------------------------------------------------
function views(current) {
  const item = (list, label) => h("button", { type: "button", class: "tab", "aria-current": list === current && "page", onclick: () => go(list) }, label);
  return h(
    "nav",
    { "aria-label": T.views },
    item("reports", T.reports),
    item("waiting", latest.waits ? T.waitingNew : T.waiting),
    item("hidden", T.hidden),
    item("blocks", T.blocks),
    latest.here.length > 0 && h("p", { class: "here" }, T.here(latest.here)),
  );
}

// The first stop on a list: past the four views, to the list itself. It
// changes no address.
function skip(main) {
  const onclick = (event) => {
    event.preventDefault();
    const heading = main.querySelector("h1");
    heading.tabIndex = -1;
    heading.focus();
  };
  return h("a", { href: "#", class: "skip", onclick }, T.skipViews);
}

// --- The four lists ------------------------------------------------------
const title = (text, seen = false) => h("h1", seen ? {} : { class: "sr-only" }, text);
const listOf = (items, empty) => (items.length ? items : [h("p", { class: "note" }, empty)]);
// A button on a report's card. about: the id of the card's heading.
const button = (label, about, onclick) => h("button", { type: "button", "aria-describedby": about, onclick }, label);
// The database shows an account only in the first 4 hours after a report.
const accountButton = (report, list) => (about) => [report.can_open && button(T.seeAccount, about, () => seeAccount(report, list))];

// One that I have asked to hide, with its text off already, has nothing left to
// ask for.
const live = (report) =>
  card(report, {
    lines: [report.asked && T.youAskedHide],
    buttons: (about) => [
      !(report.asked && report.taken_off) && button(report.needs_second ? T.askHide : T.hide, about, () => hideReport(report)),
      ...accountButton(report, "reports")(about),
    ],
  });

const LISTS = {
  reports(said) {
    const lastLogin = session.lastLogin === null ? T.firstLogin : T.lastLogin(moment.format(new Date(session.lastLogin)));
    const refresh = h("button", { type: "button", id: "refresh", onclick: () => go("reports", { focus: "refresh" }) }, T.refresh);
    return [
      title(T.reports),
      h("p", { class: "note" }, lastLogin),
      h("section", {}, h("div", { class: "heading" }, h("h2", {}, T.checkFirst), refresh), h("p", { class: "note" }, T.atRandom), listOf(said.first.map(live), T.noneToCheck)),
      h("section", {}, h("h2", {}, T.otherReports), listOf(said.others.map(live), T.noOthers)),
    ];
  },
  waiting({ request }) {
    if (!request) return [title(T.oneRequest, true), h("p", {}, T.nothingWaits)];
    return [
      title(T.oneRequest, true),
      h("p", {}, T.requests[request.what](request.days)),
      request.report
        ? card(request.report, { buttons: ["block", "delete", "lift"].includes(request.what) ? accountButton(request.report, "waiting") : undefined })
        : h("p", { class: "note" }, T.reportLeft),
      h("p", {}, T.reasonGiven(T.reasons[request.reason])),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", "aria-describedby": "with-passkey", onclick: () => answer(request, false) }, T.no),
        h("button", { type: "button", class: "primary", "aria-describedby": "with-passkey", onclick: () => answer(request, true) }, T.yes[request.what]),
        h("span", { id: "with-passkey", class: "note" }, T.bothWithPasskey),
      ),
    ];
  },
  hidden({ hidden }) {
    return [
      title(T.hiddenReports),
      ...listOf(
        hidden.map((report) => {
          const textOnly = report.taken_off;
          const by = textOnly ? T.textTakenOffBy : T.hiddenBy;
          const label = report.restore_needs_second ? T.askRestore : textOnly ? T.restoreText : T.restore;
          return card(report, {
            brief: true,
            marks: textOnly ? [T.stillOnMap] : [],
            lines: [by(report.moderators, hourOf(report.hour), T.reasons[report.reason]), report.asked && T.youAskedRestore],
            buttons: (about) => [!report.asked && button(label, about, () => restore(report))],
          });
        }),
        T.noneHidden,
      ),
    ];
  },
  blocks({ blocks }) {
    return [
      title(T.blocksHiding, true),
      ...listOf(
        blocks.map((block, i) => {
          const about = `block-${i}`;
          return h(
            "section",
            { class: "block" },
            h("h2", { id: about }, T.blockedBy(block.moderators, hourOf(block.hour), T.reasons[block.reason])),
            block.report ? card(block.report, { brief: true }) : h("p", { class: "note" }, T.reportLeft),
            block.asked
              ? h("p", {}, T.youAskedLift)
              : h("div", { class: "actions" }, button(block.lift_needs_second ? T.askLift : T.lift, about, () => lift(block))),
          );
        }),
        T.noBlocks,
      ),
    ];
  },
};

// Runs something that asks the server. A session that ended meanwhile has
// cleared the page already.
export async function run(task) {
  try {
    await task();
  } catch (error) {
    if (!(error instanceof Gone)) say(T.unreachable);
  }
}

// focus: the id of what gets the focus instead of the heading. message: what
// to announce.
export function go(list, { focus, message = "" } = {}) {
  const turn = ++wanted;
  return run(async () => {
    say(T.pleaseWait);
    const said = await ask({ op: "read", list });
    if (turn !== wanted) return;
    if (!said.ok) return say(said.code === "unreachable" ? T.unreachable : T.wentWrong);
    used();
    latest = { here: said.here, waits: said.new, left: said.left };
    say(message);
    const main = h("main", {}, LISTS[list](said));
    show([skip(main), views(list), main], focus && main.querySelector(`#${focus}`));
  });
}

// A list that is still on its way doesn't take the place of what is opened now.
export function stopLoading() {
  wanted++;
}

// The next session starts without anything from this one.
export function forgetViews() {
  wanted++;
  latest = { here: [], waits: false, left: {} };
}
