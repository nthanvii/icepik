import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useKeepNotices } from "@/lib/device-storage";
import { focusFirst } from "@/lib/focus";
import type { MessageKey, Values } from "@/lib/i18n/core";

// A message at the top of the screen: the key of its text and the values to
// fill in, so it follows a change of language while it shows. A string is a
// finished text from elsewhere (lib/alerts/upkeep.ts).
type NoticeMessage = { key: MessageKey; values?: Values };
export type Notice = string | NoticeMessage;
export const msg = (key: MessageKey, values?: Values): NoticeMessage => ({ key, values });
// Which notice it is, for those that can stop being true while they show
// (over): the connection is lost, the account isn't ready, a saved account was
// logged out on another device, the location can't be seen, and what was wrong
// with the place searched for or with the spot tapped for a report.
// report: something is missing from a report, or all of it. Nothing else says
// that, so "connection lost" waits until this one is gone.
type NoticeKind = "connection-lost" | "account" | "logged-out" | "location" | "searched-place" | "spot" | "report";
const signatureOf = (notice: Notice) => (typeof notice === "string" ? notice : JSON.stringify(notice));

// How long a notice stays (it was 6 seconds: too short to read for many people).
const NOTICE_MS = 20_000;
// A photo shown large, or the question before posting, is on screen: the
// browser's own modal dialogs, which lie over everything else in the page.
export const modalOpen = () => document.querySelector("dialog[open]") !== null;

export type Notices = ReturnType<typeof useNotices>;

// The notice on screen (NoticeBox draws it). It stays NOTICE_MS.
// WCAG 2.2.1, without a pause button: the time stops while the pointer is
// over it or focus is in it, and for good once it's tapped or clicked.
// Settings' "Keep messages until I close them" turns the time limit off.
// Its close button, Escape in it, or a swipe sideways closes it at once.
// Under a photo shown large, or the question before posting (modalOpen), the
// time waits: nobody can hear or close the notice then, and on phones nobody
// sees it. One that came meanwhile is shown again afterwards. `covered` says
// when one of the two opens and closes.
export function useNotices(covered: boolean) {
  const [notice, setNotice] = useState<{ says: Notice; kind: NoticeKind | null } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const keepAll = useKeepNotices();
  const keepAllNow = useRef(keepAll);
  useEffect(() => {
    keepAllNow.current = keepAll;
    if (keepAll) window.clearTimeout(timer.current);
  }, [keepAll]);
  // Tapped or clicked: this notice stays until it's closed or replaced.
  const kept = useRef(false);
  // Whether the pointer is over the notice's box, and whether focus is in it.
  const use = useRef({ pointer: false, focus: false });
  // Whether it came under a photo, or under that question.
  const missed = useRef(false);
  // The message on screen, and a pending re-show of it (see show).
  const onScreen = useRef("");
  const kindOnScreen = useRef<NoticeKind | null>(null);
  const again = useRef<number | undefined>(undefined);
  const startTimer = useCallback(() => {
    window.clearTimeout(timer.current);
    const { pointer, focus } = use.current;
    if (keepAllNow.current || kept.current || pointer || focus || modalOpen()) return;
    timer.current = window.setTimeout(() => {
      onScreen.current = "";
      kindOnScreen.current = null;
      setNotice(null);
    }, NOTICE_MS);
  }, []);

  // "Connection lost" had to let one about a report, or about being logged
  // out, go first. From then on it waits until none is on screen, or it would
  // take the next one away.
  const waits = useRef(false);
  // false: it isn't shown, because another one has to go first.
  const show = useCallback(
    (says: Notice, kind: NoticeKind | null = null): boolean => {
      if (kind === "connection-lost") {
        const first = kindOnScreen.current === "report" || kindOnScreen.current === "logged-out";
        waits.current = first || (waits.current && onScreen.current !== "");
        if (waits.current) return false;
      }
      // Whoever posts and votes from another account now has to hear why.
      kept.current = kind === "logged-out";
      missed.current = modalOpen();
      window.clearTimeout(again.current);
      const signature = signatureOf(says);
      if (onScreen.current === signature) {
        // The same message again (a second pin refused in a row): screen
        // readers only announce a change, so it goes away for a moment first.
        setNotice(null);
        again.current = window.setTimeout(() => setNotice({ says, kind }), 150);
      } else setNotice({ says, kind });
      onScreen.current = signature;
      kindOnScreen.current = kind;
      startTimer();
      return true;
    },
    [startTimer],
  );

  // When a photo or the question opens, the notice's time stops; when it
  // closes, the notice gets all of its time.
  const onCovered = useEffectEvent(() => {
    if (notice && missed.current && !covered) show(notice.says, notice.kind);
    else if (onScreen.current) startTimer();
  });
  useEffect(() => {
    onCovered();
  }, [covered]);

  // Where focus was before it went into the notice: it goes back there when
  // the notice closes.
  const cameFrom = useRef<HTMLElement | null>(null);
  const used = useCallback(
    (by: "pointer" | "focus", yes: boolean, from?: HTMLElement) => {
      use.current[by] = yes;
      if (from) cameFrom.current = from;
      startTimer();
    },
    [startTimer],
  );
  const keep = useCallback(() => {
    kept.current = true;
    window.clearTimeout(timer.current);
  }, []);
  const box = useRef<HTMLDivElement>(null);
  // Nothing says "left" when the box goes from under the pointer.
  const setBox = useCallback((element: HTMLDivElement | null) => {
    box.current = element;
    if (!element) use.current = { pointer: false, focus: false };
  }, []);
  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    window.clearTimeout(again.current);
    const hadFocus = box.current?.contains(document.activeElement) ?? false;
    onScreen.current = "";
    kindOnScreen.current = null;
    setNotice(null);
    if (hadFocus) {
      // The box can stay, for the line about the location. No blur event says
      // that focus has left the button in it, and time would stand still.
      use.current.focus = false;
      const back = cameFrom.current;
      window.requestAnimationFrame(() => focusFirst([back, "#main"]));
    }
  }, []);

  // What these said isn't true any more: they go at once, also when messages
  // stay until they're closed. Any other notice stays.
  const over = useCallback(
    (...kinds: NoticeKind[]) => {
      if (kinds.includes("connection-lost")) waits.current = false;
      if (kindOnScreen.current && kinds.includes(kindOnScreen.current)) dismiss();
    },
    [dismiss],
  );

  return { notice, show, dismiss, over, used, keep, setBox };
}
