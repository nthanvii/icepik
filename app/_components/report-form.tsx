"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { addSightingPhoto } from "@/app/actions/photos";
import { postSighting } from "@/app/actions/sightings";
import type { Refusal } from "@/lib/block";
import { NEARBY_RADIUS_M, PIN_ROUNDING_M, distanceMeters } from "@/lib/geo";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { postedAgain, sameSpot, type FindReport, type SentReport } from "@/lib/find-report";
import { useUnits } from "@/lib/units";
import { formatNumber } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import type { PhotoAccess } from "@/lib/photo-access";
import type { PreparedPhoto } from "@/lib/photos";
import { runAction } from "@/lib/run-action";
import {
  CATEGORIES,
  LIMITS,
  categoryHint,
  categoryKeyName,
  categoryLabel,
  sightingTitle,
  statusLabel,
  statusOf,
  timeAgo,
  type Category,
  type Sighting,
} from "@/lib/sightings";
import { useLayout } from "@/lib/layout";
import {
  BarrierIcon,
  CarIcon,
  ChevronIcon,
  MoreIcon,
  PersonIcon,
  PlaceIcon,
  PlusIcon,
  SearchIcon,
  StatusIcon,
} from "./icons";
import { shortPlaceName } from "./map-pins";
import { PhotoPicker } from "./photo-picker";
import { PostCheck } from "./post-check";
import type { Point } from "./sightings-map";

// After these answers the report may be on the map all the same: the answer
// got lost, or something failed on the way.
const MAYBE_POSTED: ReadonlySet<ErrorCode> = new Set<ErrorCode>(["offline", "rateLimited", "generic"]);
// A connection can hang without breaking. After SLOW_MS without an answer the
// form can be left, and a photo counts as not added after PHOTO_LIMIT_MS.
const SLOW_MS = 30_000;
const PHOTO_LIMIT_MS = 60_000;
// Refusals that count for the report's other photos too.
const NO_PHOTO_AT_ALL: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  "blocked",
  "photoAccountTooNew",
  "photoNeedsAccount",
  "photosUnavailable",
  "photoNotYours",
  "photoLimit",
]);

// What is said once a report is on the map ("notice." and this).
// photosNotAdded: not every photo could be added. postedUnchanged: something
// was changed after the press of "Post sighting" that brought it there.
export type PostedNotice = "posted" | "photosNotAdded" | "postedUnchanged";

// The Details counter shows once this many characters or fewer are left.
const COUNTER_FROM = 40;

type Props = {
  point: Point;
  // The report is at a searched place. `spot`: the one found for it; `moved`:
  // the pin was moved away from there; onReturn puts it back.
  searched?: { label: string; spot: Point; moved: boolean; onReturn: () => void } | null;
  sightings: Sighting[];
  myPosts: ReadonlySet<string>;
  now: number;
  onMoveSpot: () => void;
  onCancel: () => void;
  // Whether anything has been entered, so Escape can ask before it's lost.
  // maybePosted: posting it failed, but it may be on the map all the same.
  onTyped: (typed: boolean, maybePosted?: boolean) => void;
  // The report is posted, and its photos are still to be sent.
  onSent: (id: string) => void;
  // The report is on the map. left: the form was closed before the answer came
  // (SLOW_MS).
  onPosted: (sighting: Sighting, says: PostedNotice, left?: boolean) => void;
  // The form was closed, and then no answer came, or a no.
  onMaybeNotPosted: () => void;
  // Whether a refusal was because of a block, and then it's said.
  onRefused: (refusal: Refusal) => Promise<boolean>;
  // The last report that was sent and isn't known to be posted, also from a
  // form that was closed since. findReport: whether it was, all the same.
  lastSentRef: React.RefObject<SentReport | null>;
  findReport: FindReport;
  // Whether the report is being posted: the form stays open until it's done.
  onBusy: (busy: boolean) => void;
  onShowSighting: (id: string) => void;
  // "Move pin": the form is kept, but out of sight.
  hidden: boolean;
  // Whether this account can add photos (photo-picker.tsx).
  photoAccess: PhotoAccess;
  // The large photo's "Done" lies over "Post sighting", and on phones its
  // "Remove this photo" and Close over the form's Cancel and Close. The rest
  // of a double press on them lands there, and does nothing
  // (lib/double-press.ts).
  onPhotoOpen: (open: boolean) => void;
  isStrayPress: (event: { timeStamp: number }) => boolean;
};

// "What did you see?": each kind's icon, in its chip, as Settings' sections.
const CATEGORY_ICON: Record<Category, React.ReactNode> = {
  patrol: <PersonIcon />,
  vehicle: <CarIcon />,
  checkpoint: <BarrierIcon />,
  raid: <PlaceIcon name="home" />,
  other: <MoreIcon />,
};

// A count box with something in it that is no number ("5-10"): it stays in
// the box, but the browser hands over "" for it, like for an empty one.
const UNREADABLE = "?";

// What the work answers, or null if it takes longer.
function within<T>(limit: number, work: Promise<T>): Promise<T | null> {
  let timer = 0;
  const end = new Promise<null>((done) => (timer = window.setTimeout(() => done(null), limit)));
  return Promise.race([work, end]).finally(() => window.clearTimeout(timer));
}

// "" means "not sure". Anything else must be a whole number from 0 to 99.
function parseCount(value: string): number | null | undefined {
  if (value.trim() === "") return null;
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 && count <= LIMITS.count ? count : undefined;
}

// How many agents or vehicles. errorId: the message about a count is on screen.
function CountField({
  label,
  value,
  onChange,
  errorId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  errorId?: string;
}) {
  const { t } = useT();
  const wrong = errorId !== undefined && parseCount(value) === undefined;
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={LIMITS.count}
        step={1}
        placeholder={t("report.countPlaceholder")}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? errorId : undefined}
        value={value === UNREADABLE ? "" : value}
        autoComplete="off"
        enterKeyHint="next"
        // A focused number box would change under the mouse wheel as the
        // page scrolls; letting go of it keeps the count.
        onWheel={(event) => event.currentTarget.blur()}
        // Not onChange: React leaves that out when the value stays "".
        onInput={({ currentTarget: box }) => onChange(box.validity.badInput ? UNREADABLE : box.value)}
      />
    </label>
  );
}

export function ReportForm({
  point,
  searched,
  sightings,
  myPosts,
  now,
  onMoveSpot,
  onCancel,
  onTyped,
  onSent,
  onPosted,
  onMaybeNotPosted,
  onRefused,
  lastSentRef,
  findReport,
  onBusy,
  onShowSighting,
  hidden,
  photoAccess,
  onPhotoOpen,
  isStrayPress,
}: Props) {
  const { t, tr } = useT();
  const units = useUnits();
  const [category, setCategory] = useState<Category | null>(null);
  const [agents, setAgents] = useState("");
  const [vehicles, setVehicles] = useState("");
  // The suggested label fills the field until the person edits it.
  const [suggested, setSuggested] = useState<{ key: string; label: string } | null>(null);
  const [typedLabel, setTypedLabel] = useState<string | null>(null);
  // Another place searched for while the pin is moved: what was typed named the
  // last one, so the street there fills the field again. A pin moved by hand
  // keeps it: that is mostly the same corner, put right.
  const searchedSpot = searched ? `${searched.spot.lat},${searched.spot.lng}` : null;
  const [labelledSpot, setLabelledSpot] = useState(searchedSpot);
  if (searchedSpot !== labelledSpot) {
    setLabelledSpot(searchedSpot);
    setTypedLabel(null);
  }
  // An example of a location, under the box: too long for the box itself on
  // phones. It comes once the box is found empty, so the form stays short for
  // everyone else, and then stays, so nothing moves while the person types.
  const [showExample, setShowExample] = useState(false);
  const [description, setDescription] = useState("");
  // Phones: the details box opens when asked for, so the form fits the
  // screen without scrolling. Larger screens always show it.
  // Left empty, it folds back into "Add details (optional)".
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsBox = useRef<HTMLTextAreaElement>(null);
  const pointerDown = useRef(false);
  const phone = useLayout() === "phone";
  const showDetails = !phone || detailsOpen || description !== "";
  const charactersLeft = LIMITS.description - description.length;
  const [busy, setBusy] = useState(false);
  // The sightings when "Post sighting" was pressed: live updates bring this
  // report too, while it's being posted, and it isn't one to confirm instead.
  const [sightingsBefore, setSightingsBefore] = useState<Sighting[] | null>(null);
  // Whether this form has sent its report before. What is changed in it since,
  // its kind or its pin too, doesn't make it another one.
  const sentBefore = useRef(false);
  // What was on the map when this form was opened: the person had seen that.
  const [atOpening] = useState(() => new Set(sightings.map((sighting) => sighting.id)));
  // The JPEG copies of the chosen photos (lib/photos.ts), in memory only.
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  // While the photos are sent, after the report: which one.
  const [sending, setSending] = useState<{ number: number; count: number } | null>(null);
  // A photo is being made ready, or is open large (photo-picker.tsx). A report
  // sent meanwhile waits for it, so no photo is left out or sent uncovered.
  // (A press on "Post sighting" just as a photo closes is ignored instead:
  // isStrayPress.) A newly chosen photo that opens large, or a message
  // about a photo, stops the wait: the person sees it first.
  const [photoWork, setPhotoWork] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // Phones: the safety tip is on screen, after "Post sighting" was pressed.
  // Once answered it isn't asked again for this report.
  const [checking, setChecking] = useState(false);
  const checked = useRef(false);
  const stopWaiting = useCallback(() => setWaiting(false), []);
  useEffect(() => {
    if (photoWork || !waiting) return;
    // Not at once: when "Post sighting" is pressed at the very moment a photo
    // is ready, the browser is still sending the form for that press, and
    // silently ignores being asked to send it again.
    const timer = window.setTimeout(() => {
      setWaiting(false);
      form.current?.requestSubmit();
    });
    return () => window.clearTimeout(timer);
  }, [photoWork, waiting]);
  // No answer about the report for so long that the person may leave the form
  // (SLOW_MS). It can't be posted again meanwhile: a second try would only wait
  // behind the first, and go out after it.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy || sending) return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      window.clearTimeout(timer);
      setSlow(false);
    };
  }, [busy, sending]);
  // What is filled in now, for when an answer comes: the form can be changed
  // while its report is on the way.
  const filledIn = useRef({ category, agents, vehicles, typedLabel, description });
  useEffect(() => {
    filledIn.current = { category, agents, vehicles, typedLabel, description };
  }, [category, agents, vehicles, typedLabel, description]);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  // Only while posting: waiting for a photo, Cancel still closes the form.
  // The pin and the sightings nearby are held then too: the report is on its
  // way with the pin as it was, and the form closes by itself.
  const held = busy && !slow;
  useEffect(() => {
    onBusy(held);
  }, [held, onBusy]);
  useEffect(() => () => onBusy(false), [onBusy]);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  // The previews' blob: addresses are released when the form closes.
  useEffect(() => () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.url)), []);
  const [message, setMessage] = useState<ErrorCode | null>(null);
  // Which field the message is about, so the field says it's invalid and
  // points at the message (null: the message is about the whole form).
  const [problem, setProblem] = useState<"category" | "counts" | null>(null);
  // It goes once that field is right, not only at the next "Post sighting".
  const solved =
    (problem === "category" && category !== null) ||
    (problem === "counts" && parseCount(agents) !== undefined && parseCount(vehicles) !== undefined);
  const missing = solved ? null : problem;
  // Counts the presses of "Post sighting": the message is a new one each time,
  // so screen readers say it again when the mistake is still the same.
  const [press, setPress] = useState(0);
  // Said to screen readers when the search icon has put the pin back.
  const [pinReturned, setPinReturned] = useState(false);
  const moveButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const errorId = `${id}-error`;
  const nearbyTitleId = `${id}-nearby-title`;

  const pointKey = `${point.lat},${point.lng}`;
  const label = typedLabel ?? (suggested?.key === pointKey ? suggested.label : "");

  // A kind chosen, a count, the location edited or details typed: losing
  // that to a stray Escape is asked about first (map-app.tsx).
  // Not once it may be on the map: "won't be sent" could be wrong then.
  const typed =
    !slow &&
    (category !== null ||
      agents !== "" ||
      vehicles !== "" ||
      typedLabel !== null ||
      description.trim() !== "" ||
      photos.length > 0);
  const maybePosted = message !== null && MAYBE_POSTED.has(message);
  useEffect(() => {
    onTyped(typed, maybePosted);
  }, [typed, maybePosted, onTyped]);
  useEffect(() => () => onTyped(false), [onTyped]);
  // Reloading, closing the tab or leaving the site asks too, as Escape does.
  useEffect(() => {
    if (!typed) return;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [typed]);

  // Suggest street names for the rounded spot. The point goes in the request
  // body, and the server asks the geocoder, so it never sees this device.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/reverse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: point.lat, lng: point.lng }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { street?: string; block?: number | null } | null) => {
        if (cancelled) return;
        if (!data?.street) setShowExample(true);
        else {
          // The label is built here, from a message, so each language orders it its own way.
          const label =
            typeof data.block === "number"
              ? t("place.blockOf", {
                  block: formatNumber(data.block, { useGrouping: false }),
                  street: data.street,
                })
              : data.street;
          setSuggested({ key: `${point.lat},${point.lng}`, label: label.slice(0, LIMITS.label) });
        }
      })
      .catch(() => {
        if (!cancelled) setShowExample(true);
      });
    return () => {
      cancelled = true;
    };
  // Not t: the label is made when the answer arrives, in the language of that moment.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point.lat, point.lng]);

  const nearby = (sightingsBefore ?? sightings)
    .map((sighting) => ({
      sighting,
      distance: distanceMeters(point.lat, point.lng, sighting.lat, sighting.lng),
    }))
    .filter(({ distance }) => distance <= NEARBY_RADIUS_M)
    .sort((a, b) => a.distance - b.distance);

  // Nothing is posted until "Post sighting" is pressed. Enter in a text or
  // number field, which browsers treat as submitting the form, moves on to
  // the next field, as a phone keyboard's "Next" key promises. Not while an
  // input method is composing (Enter then picks the word).
  function onKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    const field = event.target;
    if (event.key !== "Enter" || !(field instanceof HTMLInputElement)) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (field.type === "radio") return;
    const fields = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        'input:not([type="radio"]):not([type="file"]), textarea, .add-details',
      ),
    ];
    fields[fields.indexOf(field) + 1]?.focus();
  }

  // A finger or mouse button is down: the form mustn't change size under it.
  useEffect(() => {
    const down = () => (pointerDown.current = true);
    const up = () => (pointerDown.current = false);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, []);

  // Phones: details left empty fold back into "Add details (optional)" when
  // the box loses focus. Not while the finger that moved focus is still
  // down (the form would shrink under it, and a tap meant for Post sighting
  // would land on something else), and not when focus only left the page
  // (switching apps to copy something keeps the box open).
  function foldIfEmpty() {
    const fold = () => {
      if (document.activeElement === detailsBox.current) return;
      if (detailsBox.current?.value.trim()) return;
      setDescription("");
      setDetailsOpen(false);
    };
    if (!pointerDown.current) return void window.setTimeout(fold);
    const lifted = new AbortController();
    for (const type of ["pointerup", "pointercancel"]) {
      document.addEventListener(
        type,
        () => {
          lifted.abort();
          window.setTimeout(fold);
        },
        { signal: lifted.signal },
      );
    }
  }

  // The search icon replaces the "Searched" notice once the pin has moved.
  // It goes away when used, so focus moves on to "Move pin".
  function returnToSearch() {
    if (busy) return;
    searched?.onReturn();
    setPinReturned(false);
    window.requestAnimationFrame(() => {
      setPinReturned(true);
      moveButton.current?.focus();
    });
  }

  const searchedName = searched ? shortPlaceName(searched.label) : "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button isn't disabled meanwhile: it would lose focus. (While the
    // report waits for a photo, this is also how it is sent at last.)
    if (busy) return;
    setPress((count) => count + 1);
    const agentCount = parseCount(agents);
    const vehicleCount = parseCount(vehicles);

    if (!category) {
      setProblem("category");
      return setMessage("chooseCategory");
    }
    if (agentCount === undefined || vehicleCount === undefined) {
      setProblem("counts");
      return setMessage("countsRange");
    }
    if (phone && !checked.current) {
      setMessage(null);
      setProblem(null);
      return setChecking(true);
    }
    if (photoWork) {
      setMessage(null);
      setProblem(null);
      return setWaiting(true);
    }

    setBusy(true);
    setSightingsBefore(sightings);
    setMessage(null);
    setProblem(null);
    const spot = { lat: point.lat, lng: point.lng, category };
    // This report may be on the map already, or still on its way: from this
    // form, or from one that was closed before its answer came.
    const last = lastSentRef.current;
    const before = last && (sentBefore.current || sameSpot(last, spot)) ? last : null;
    if (before) postedAgain.add(before);
    let earlier: { sighting: Sighting | null } | null = { sighting: null };
    let lost = false;
    if (before) {
      const answer = await before.answer;
      lost = !answer.ok && answer.code === "offline";
      if (answer.ok) earlier = { sighting: answer.data };
      else if (MAYBE_POSTED.has(answer.code)) earlier = await findReport(before);
    }
    // It was on the map when a new form was opened: this one is another report.
    const another = !sentBefore.current && !!earlier?.sighting && atOpening.has(earlier.sighting.id);
    if (another) earlier = { sighting: null };
    // The form was closed: nothing goes out after that.
    if (left.current && !earlier?.sighting) return onMaybeNotPosted();
    // It can't be found out: posting again could make a second pin.
    if (!earlier) {
      setBusy(false);
      setSightingsBefore(null);
      // After a lost connection it's most likely still that.
      return setMessage(lost || !navigator.onLine ? "offline" : "generic");
    }
    let sent = before;
    if (!earlier.sighting) {
      const known = (!another && before?.known) || new Set([...myPosts, ...sightings.map((sighting) => sighting.id)]);
      const report = {
        ...spot,
        agentCount,
        vehicleCount,
        locationLabel: label.trim() || null,
        description: description.trim() || null,
      };
      sent = { ...report, known, answer: runAction(() => postSighting(report)) };
      lastSentRef.current = sent;
      sentBefore.current = true;
    }
    const result = earlier.sighting ? { ok: true as const, data: earlier.sighting } : await sent!.answer;
    // Whether something was changed after the press that this report is from.
    // A location only counts when it was typed or taken out by hand: a street
    // can be suggested later. In a new form, any other box that was left empty
    // takes nothing away from the first.
    const changed = () => {
      const now = filledIn.current;
      const differs = <T,>(value: T | null, then: T | null) => value !== then && (value !== null || sentBefore.current);
      return (
        !sameSpot(sent!, spot) ||
        now.category !== sent!.category ||
        differs(parseCount(now.agents), sent!.agentCount) ||
        differs(parseCount(now.vehicles), sent!.vehicleCount) ||
        (now.typedLabel !== null && (now.typedLabel.trim() || null) !== sent!.locationLabel) ||
        differs(now.description.trim() || null, sent!.description)
      );
    };
    const says = (photosFailed: boolean): PostedNotice => (changed() ? "postedUnchanged" : photosFailed ? "photosNotAdded" : "posted");
    // What was typed stays in the form.
    if (!result.ok && (await onRefused(result))) {
      setBusy(false);
      return setSightingsBefore(null);
    }
    // The form was closed: if the report is on the map all the same, it's said.
    if (!result.ok && left.current) {
      const found = MAYBE_POSTED.has(result.code) ? await findReport(sent!) : null;
      if (postedAgain.has(sent!)) return;
      if (!found?.sighting) return onMaybeNotPosted();
      if (lastSentRef.current === sent) lastSentRef.current = null;
      return onPosted(found.sighting, says(photos.length > 0), true);
    }
    // On failure everything the person typed, and the photos, stay in the form.
    if (!result.ok) {
      setBusy(false);
      setSightingsBefore(null);
      return setMessage(result.code);
    }

    if (lastSentRef.current === sent) lastSentRef.current = null;
    onSent(result.data.id);
    // Whoever closed the form meanwhile sends no photos any more.
    if (left.current) return onPosted(result.data, says(photos.length > 0), true);
    // The report is posted. Then each photo, one request each; one that
    // fails leaves the report as it is. None goes when the account changed
    // (in another tab) to one that can't add photos: it would be refused, and
    // a photo that was open then may not have its covers.
    const allowed = photoAccess.kind === "allowed" ? photos : [];
    let sighting = result.data;
    let failed = allowed.length < photos.length;
    let refusal: Refusal | null = null;
    for (const [index, photo] of allowed.entries()) {
      setSending({ number: index + 1, count: allowed.length });
      const data = new FormData();
      data.set("sightingId", sighting.id);
      data.set("photo", photo.blob, "photo.jpg");
      const added = await within(PHOTO_LIMIT_MS, runAction(() => addSightingPhoto(data)));
      if (added?.ok) sighting = added.data;
      else {
        failed = true;
        if (added) refusal = added;
        // The next one would only wait behind one that hangs.
        if (!added || NO_PHOTO_AT_ALL.has(added.code)) break;
      }
    }
    setSending(null);
    setBusy(false);
    onPosted(sighting, says(failed));
    if (refusal) void onRefused(refusal);
  }

  return (
    <form ref={form} className="report-form" onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <div className="spot">
        {searched && !searched.moved ? (
          <div className="spot-searched" title={searched.label}>
            <SearchIcon />
            {/* The short name shows; screen readers get the full one. */}
            <span
              className="spot-searched-name"
              // Scrolled, the end of a long name shows instead of the "…".
              onScroll={(event) => event.currentTarget.toggleAttribute("data-scrolled", event.currentTarget.scrollLeft > 0)}
            >
              <span aria-hidden="true">{t("place.searched", { name: searchedName })}</span>
              <span className="visually-hidden">{t("place.searched", { name: searched.label })}</span>
            </span>
          </div>
        ) : null}
        <div className="spot-row">
          <p className="spot-line">
            {searched?.moved ? (
              <button
                type="button"
                className="spot-searched-return"
                aria-label={t("report.returnPin", { name: searchedName })}
                title={t("report.returnPin", { name: searchedName })}
                aria-disabled={busy || undefined}
                onClick={returnToSearch}
              >
                <SearchIcon />
              </button>
            ) : null}
            {/* The message has a no-break space in "100 m", which keeps it together on narrow screens. */}
            <span>{t("report.pinPlaced", { distance: units.distance(PIN_ROUNDING_M) })}</span>
          </p>
          {/* Not while the report waits for a photo either: it would be sent
              while the person is choosing another spot. */}
          <button
            ref={moveButton}
            type="button"
            className="text-button"
            aria-disabled={busy || waiting || undefined}
            onClick={() => {
              if (!busy && !waiting) onMoveSpot();
            }}
          >
            {t("report.movePin")}
          </button>
        </div>
      </div>
      <p className="visually-hidden" role="status">
        {searched && !searched.moved && pinReturned ? t("report.pinReturned") : ""}
      </p>

      {/* At the top: with the buttons always in view, a report can be posted
          without scrolling to the end of the form. Phones have no room for it
          here, so there it comes up when Post is pressed. */}
      {phone ? null : <p className="form-tip">{t("report.safetyTip")}</p>}

      {nearby.length ? (
        <section className="nearby" aria-labelledby={nearbyTitleId}>
          <h3 id={nearbyTitleId}>{t("report.nearbyTitle")}</h3>
          <p>{t("report.nearbyIntro")}</p>
          <ul role="list">
            {nearby.map(({ sighting, distance }) => (
              <li key={sighting.id}>
                <button
                  type="button"
                  className="nearby-row"
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (!busy) onShowSighting(sighting.id);
                  }}
                >
                  <span className={`row-icon status-${statusOf(sighting)}`}>
                    <StatusIcon status={statusOf(sighting)} />
                  </span>
                  <span className="row-text">
                    <span className="row-address">{sightingTitle(sighting)}</span>
                    <span className="row-meta facts">
                      <span>{statusLabel(statusOf(sighting))}</span>{" "}
                      <span>{timeAgo(sighting.created_at, now)}</span>{" "}
                      <span>{t("distance.away", { distance: units.distance(distance) })}</span>
                      {myPosts.has(sighting.id) ? <> <span>{t("sighting.yourPost")}</span></> : null}
                    </span>
                  </span>
                  <ChevronIcon direction="right" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <fieldset
        className="choice-group"
        aria-describedby={missing === "category" ? errorId : undefined}
      >
        <legend>{t("report.categoryLegend")}</legend>
        <div className="choices">
          {CATEGORIES.map((option) => (
            <label key={option} className="choice">
              <input
                type="radio"
                name="category"
                value={option}
                checked={category === option}
                aria-invalid={missing === "category" || undefined}
                onChange={() => setCategory(option)}
              />
              <span className="icon-chip" aria-hidden="true">
                {CATEGORY_ICON[option]}
              </span>
              <span className="choice-label">{categoryLabel(option)}</span>
              <span className="choice-hint">{categoryHint(option)}</span>
            </label>
          ))}
        </div>
        {/* Phones show only the kinds' names, two to a row, and the chosen
            one's hint here. Screen readers hear each hint with its kind. */}
        {category ? (
          <p className="kind-now" aria-hidden="true">
            {tr(`report.kindNow.${categoryKeyName(category)}`, {}, { b: (chunks) => <b>{chunks}</b> })}
          </p>
        ) : null}
      </fieldset>

      <div className="count-row">
        <CountField label={t("report.agents")} value={agents} onChange={setAgents} errorId={problem === "counts" ? errorId : undefined} />
        <CountField label={t("report.vehicles")} value={vehicles} onChange={setVehicles} errorId={problem === "counts" ? errorId : undefined} />
      </div>

      <label>
        {t("report.location")}
        {/* Autofill off: a shared phone's browser mustn't offer past report
            locations to the next person. Street names aren't "corrected",
            and spellcheck is off: some browsers' enhanced spellcheck sends
            the text to their servers. */}
        <input
          value={label}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          maxLength={LIMITS.label}
          onChange={(event) => {
            setTypedLabel(event.target.value);
            if (!event.target.value) setShowExample(true);
          }}
        />
        <small>{t("report.locationHelp")}</small>
        {showExample ? <small>{t("report.locationPlaceholder")}</small> : null}
      </label>

      {showDetails ? (
        <label>
          {t("report.details")}
          <span className="details-box">
            <textarea
              ref={detailsBox}
              rows={3}
              value={description}
              maxLength={LIMITS.description}
              autoComplete="off"
              spellCheck={false} // For the same reason as Location above.
              onBlur={() => {
                if (phone) foldIfEmpty();
              }}
              onChange={(event) => setDescription(event.target.value)}
            />
            {/* Only once it's of use: when the limit is near. Screen readers
                hear it from the line below instead. */}
            {charactersLeft <= COUNTER_FROM ? (
              <span className="counter" aria-hidden="true">
                {description.length}/{LIMITS.description}
              </span>
            ) : null}
          </span>
          <small>{t("report.detailsHelp")}</small>
          {/* The box stops taking letters at the limit without a sound:
              screen readers hear when it's near and when it's reached. */}
          <span className="visually-hidden" aria-live="polite">
            {charactersLeft === 0
              ? t("report.charsNone")
              : charactersLeft <= 20
                ? t("report.charsFew")
                : ""}
          </span>
        </label>
      ) : (
        <button
          type="button"
          className="add-details"
          onClick={() => {
            setDetailsOpen(true);
            requestAnimationFrame(() => detailsBox.current?.focus());
          }}
        >
          <PlusIcon />
          {t("report.addDetails")}
        </button>
      )}

      <PhotoPicker
        access={photoAccess}
        photos={photos}
        onChange={setPhotos}
        busy={busy || waiting}
        hidden={hidden}
        onWorking={setPhotoWork}
        onOpen={onPhotoOpen}
        onAttention={stopWaiting}
      />

      {/* Always in view. A message about the report shows here too, so it's
          seen wherever the form is scrolled to. */}
      <div className="sticky-actions report-actions">
        {message && !solved ? (
          <p key={press} id={errorId} className="form-error" role="alert">
            {t(errorKey(message))}
          </p>
        ) : slow ? (
          <p className="form-error form-wait" role="alert">
            {t("report.slow")}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={(event) => { if (!isStrayPress(event)) onCancel(); }} disabled={held}>
            {t("report.cancel")}
          </button>
          <button type="submit" className="primary-button report-submit" aria-disabled={busy || waiting || undefined} onClick={(event) => { if (isStrayPress(event)) event.preventDefault(); }}>
            {sending
              ? t("report.addingPhoto", { number: formatNumber(sending.number), count: formatNumber(sending.count) })
              : busy
                ? t("report.posting")
                : waiting
                  ? t("report.photoPreparing")
                  : t("report.post")}
          </button>
        </div>
      </div>

      {checking ? (
        <PostCheck
          onBack={() => setChecking(false)}
          onPost={() => {
            checked.current = true;
            setChecking(false);
            form.current?.requestSubmit();
          }}
        />
      ) : null}
    </form>
  );
}
