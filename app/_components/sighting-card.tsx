"use client";

import { useEffect, useRef, useState } from "react";
import { deleteSighting, voteOnSighting } from "@/app/actions/sightings";
import { translateSighting } from "@/app/actions/translate";
import { featureOn } from "@/lib/features";
import { VOTE_RADIUS_M, distanceMeters, roundCoord } from "@/lib/geo";
import { useTheme } from "@/lib/theme";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { useUnits } from "@/lib/units";
import { formatTime } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";
import { runAction } from "@/lib/run-action";
import {
  sightingSummary,
  sightingTitle,
  statusLabel,
  statusOf,
  timeAgo,
  type Sighting,
  type VoteType,
} from "@/lib/sightings";
import { useDemo } from "./demo-context";
import { ChevronIcon, CloseIcon } from "./icons";
import { SightingPhotos } from "./sighting-photos";

// Errors from the database that mean the pin should leave the map.
const GONE: ReadonlySet<ErrorCode> = new Set<ErrorCode>(["sightingExpired", "sightingMissing"]);

type Fix = { lat: number; lng: number };
type LocationProblem = "denied" | "unavailable";

// The device's position, used only to check the 1 km rule and sent only with
// a vote. It's kept in memory while this card is open and never stored. It's
// rounded like pins are, which is plenty for a 1 km check.
function currentPosition() {
  return new Promise<Fix>((resolve, reject) => {
    if (!navigator.geolocation) return reject({ code: 2 });
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: roundCoord(position.coords.latitude),
          lng: roundCoord(position.coords.longitude),
        }),
      reject,
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 },
    );
  });
}

type Props = {
  sighting: Sighting;
  // Where the map's blue dot is, if it's known: it moves along with the person.
  position: Fix | null;
  now: number;
  isMine: boolean;
  myVote: VoteType | undefined;
  signedIn: boolean;
  onClose: () => void;
  onVoted: (sighting: Sighting, vote: VoteType) => void;
  onGone: (id: string, code: ErrorCode) => void;
  onDeleted: (id: string) => void;
};

export function SightingCard({
  sighting,
  position,
  now,
  isMine,
  myVote,
  signedIn,
  onClose,
  onVoted,
  onGone,
  onDeleted,
}: Props) {
  const { t, tp, tr, lang } = useT();
  const status = statusOf(sighting);
  const title = sightingTitle(sighting);
  // A long address is cut short (one line on desktop, two on phones and
  // tablets). Then a click on it, or its chevron button, shows all of it.
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  // Buttons in the footer replace themselves ("Delete this sighting" by its
  // question, "Use my location" by the vote buttons). When the focused one
  // goes, focus goes to what took its place, not to the top of the page:
  // the safe choice if one is marked, else the first button.
  const footer = useRef<HTMLDivElement>(null);
  const focusInFooter = useRef(false);
  useEffect(() => {
    const box = footer.current;
    if (!box) return;
    const observer = new MutationObserver(() => {
      const active = document.activeElement;
      if (!focusInFooter.current || (active !== document.body && active !== box)) return;
      const next =
        box.querySelector<HTMLElement>("[data-focus-first]") ?? box.querySelector<HTMLElement>("button");
      (next ?? box).focus();
    });
    observer.observe(box, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const h2 = heading.current;
    const copy = measure.current;
    if (!h2 || !copy) return;
    const check = () =>
      setTruncated(h2.scrollWidth > h2.clientWidth + 1 || h2.scrollHeight > h2.clientHeight + 1);
    // The copy's width follows the font and the text spacing; the heading's
    // box follows the card.
    const observer = new ResizeObserver(check);
    observer.observe(h2);
    observer.observe(copy);
    return () => observer.disconnect();
  }, []);
  const expandable = truncated || expanded;
  // Phones: a card with more text than fits scrolls it between the heading and
  // the buttons. Then the keyboard has to reach it too.
  const body = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const box = body.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setScrolls(box.scrollHeight > box.clientHeight + 1));
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, [myVote]);

  return (
    <section className="detail-card" aria-labelledby="detail-title">
      <header className="detail-head">
        <h2
          ref={heading}
          id="detail-title"
          className={
            [expanded ? "detail-title-open" : "", expandable ? "detail-title-expandable" : ""]
              .filter(Boolean)
              .join(" ") || undefined
          }
          onClick={expandable ? () => setExpanded(!expanded) : undefined}
        >
          {title}
          <span className="detail-title-measure" aria-hidden="true">
            <span ref={measure}>{title}</span>
          </span>
        </h2>
        {expandable ? (
          <button
            type="button"
            className="icon-button detail-title-toggle"
            aria-expanded={expanded}
            aria-controls="detail-title"
            aria-label={t("card.fullAddress")}
            title={t("card.fullAddress")}
            onClick={() => setExpanded(!expanded)}
          >
            {/* Turned over by CSS when open (aria-expanded), so it can turn. */}
            <ChevronIcon direction="down" />
          </button>
        ) : null}
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("card.closeLabel")} title={t("card.closeTitle")} aria-keyshortcuts="Escape">
          <CloseIcon />
        </button>
      </header>

      <div
        ref={body}
        className="detail-body"
        data-scrolls={scrolls || undefined}
        tabIndex={scrolls ? 0 : undefined}
        role={scrolls ? "region" : undefined}
        aria-labelledby={scrolls ? "detail-title" : undefined}
      >
        <p className="detail-summary">{sightingSummary(sighting)}</p>
        {sighting.description && featureOn("descriptionTranslation") && sighting.description.trim() ? (
          <Description key={`${sighting.id}:${lang}`} id={sighting.id} original={sighting.description} />
        ) : sighting.description ? (
          <p className="detail-description">{sighting.description}</p>
        ) : null}
        <SightingPhotos key={sighting.id} sighting={sighting} />
        <p className="detail-status">
          <span className={`badge badge-${status}`}>{statusLabel(status)}</span>{" "}
          <span>{tp("sighting.confirmations", sighting.confirm_count)}</span>{" "}
          <span>{tp("sighting.disputes", sighting.dispute_count)}</span>
        </p>
        <p className="detail-meta facts">
          <span>
            {tr(
              "time.postedAgo",
              { age: timeAgo(sighting.created_at, now) },
              {
                posted: (chunks) => (
                  <time
                    dateTime={sighting.created_at}
                    title={t("time.postedAt", { time: formatTime(sighting.created_at) })}
                  >
                    {chunks}
                  </time>
                ),
              },
            )}
          </span>{" "}
          <span>
            {tr(
              "time.onMapUntil",
              { time: formatTime(sighting.expires_at) },
              { until: (chunks) => <time dateTime={sighting.expires_at}>{chunks}</time> },
            )}
          </span>
        </p>
        {myVote ? (
          <p className="detail-meta">
            {t(myVote === "confirm" ? "card.yourVoteConfirm" : "card.yourVoteDispute")}
          </p>
        ) : null}
      </div>

      <div
        ref={footer}
        className="detail-footer"
        tabIndex={-1}
        onFocus={() => (focusInFooter.current = true)}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && !event.currentTarget.contains(next)) {
            focusInFooter.current = false;
          }
        }}
      >
        {isMine ? (
          <OwnSighting sighting={sighting} onDeleted={onDeleted} />
        ) : signedIn ? (
          <VoteControls sighting={sighting} position={position} myVote={myVote} onVoted={onVoted} onGone={onGone} />
        ) : (
          <p className="detail-note">{t("error.accountSettingUp")}</p>
        )}
      </div>
    </section>
  );
}

// Translation lives only in this card. A different sighting or language
// mounts a fresh component, even if the previous request is still pending.
function Description({ id, original }: { id: string; original: string }) {
  const { t, lang } = useT();
  const demo = useDemo();
  const [pending, setPending] = useState(false);
  const [translated, setTranslated] = useState<string | null>(null);
  const [notice, setNotice] = useState<ErrorCode | "same" | null>(null);

  async function toggle() {
    if (pending || notice === "same") return;
    if (translated) {
      setTranslated(null);
      return;
    }
    setPending(true);
    setNotice(null);
    const result = await runAction(() => translateSighting(id, lang, demo));
    setPending(false);
    if (!result.ok) setNotice(result.code);
    else if (result.data === null) setNotice("same");
    else setTranslated(result.data);
  }

  return (
    <>
      <p className="detail-description" lang={translated ? lang : undefined} aria-live="polite">
        {translated ?? original}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="text-button min-h-6"
          aria-disabled={pending || notice === "same" || undefined}
          aria-describedby={notice ? "translation-notice" : undefined}
          onClick={toggle}
        >
          {pending ? t("card.translating") : translated ? t("card.showOriginal") : t("card.translate")}
        </button>
        {translated ? <TranslationBadge /> : null}
      </div>
      <div id="translation-notice" className="detail-hint" role="status">
        {notice === "same" ? t("card.alreadyInLanguage") : notice ? t(errorKey(notice)) : null}
      </div>
    </>
  );
}

function TranslationBadge() {
  const { t } = useT();
  const color = useTheme() === "dark" ? "white" : "color";
  const link = useRef<HTMLAnchorElement>(null);
  const [short, setShort] = useState(false);

  useEffect(() => {
    const row = link.current?.parentElement;
    const button = row?.querySelector("button");
    if (!row || !button) return;
    // Measure the actual translated button, including any text zoom. The
    // unscaled regular SVG is 176px wide and the short one is 122px.
    const observer = new ResizeObserver(() => {
      const gap = parseFloat(getComputedStyle(row).columnGap);
      setShort(row.clientWidth - button.offsetWidth - gap < 176);
    });
    observer.observe(row);
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  const size = short ? "short" : "regular";
  return (
    <a
      ref={link}
      href="http://translate.google.com"
      rel="noreferrer"
      className="flex min-h-6 shrink-0 items-center"
    >
      {/* The attribution SVG must be served unmodified. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/google-translate/svg/${color}-${size}.svg`}
        width={short ? 122 : 176}
        height={16}
        alt={t(short ? "card.googleShort" : "card.googleRegular")}
      />
    </a>
  );
}

function VoteControls({
  sighting,
  position,
  myVote,
  onVoted,
  onGone,
}: Pick<Props, "sighting" | "position" | "myVote" | "onVoted" | "onGone">) {
  const { t } = useT();
  const units = useUnits();
  // What this card found when it looked, and where the blue dot was then.
  const [found, setFound] = useState<{ fix: Fix | null; problem: LocationProblem | null; dot: Fix | null } | null>(null);
  const dot = useRef(position);
  useEffect(() => {
    dot.current = position;
  }, [position]);
  const keepFix = (fix: Fix) => setFound({ fix, problem: null, dot: dot.current });
  const keepProblem = (problem: LocationProblem) => setFound({ fix: null, problem, dot: dot.current });
  // Once the dot has moved on, that is the newer one: somebody who was too far
  // away and comes closer can vote, without opening the card again.
  const moved = position !== null && position !== found?.dot;
  const fix = moved ? { lat: roundCoord(position.lat), lng: roundCoord(position.lng) } : (found?.fix ?? null);
  const problem = moved ? null : (found?.problem ?? null);
  const [locating, setLocating] = useState(false);
  const [voting, setVoting] = useState<VoteType | null>(null);
  const [message, setMessage] = useState<ErrorCode | null>(null);
  // The demo votes from anywhere: no location is asked for or sent.
  const demo = useDemo();

  async function locate() {
    setLocating(true);
    try {
      const here = await currentPosition();
      keepFix(here);
      return here;
    } catch (error) {
      keepProblem((error as { code?: number }).code === 1 ? "denied" : "unavailable");
      return null;
    } finally {
      setLocating(false);
    }
  }

  // If location is already allowed, check the distance right away, so the
  // buttons show only when a vote can succeed.
  // Allowing location later, in the browser's site settings, takes effect in
  // a card that's already open (it said "Turn on location…").
  useEffect(() => {
    if (demo) return;
    let cancelled = false;
    let watched: PermissionStatus | null = null;
    async function check() {
      setLocating(true);
      try {
        const here = await currentPosition();
        if (!cancelled) keepFix(here);
      } catch {
        if (!cancelled) keepProblem("unavailable");
      } finally {
        if (!cancelled) setLocating(false);
      }
    }
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((permission) => {
        if (cancelled) return;
        watched = permission;
        permission.onchange = () => {
          if (!cancelled && permission.state === "granted") void check();
        };
        if (permission.state === "granted") void check();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (watched) watched.onchange = null;
    };
  }, [demo]);

  async function vote(choice: VoteType) {
    setVoting(choice);
    setMessage(null);
    const here = demo ? null : await locate();
    if (
      !demo &&
      (!here || distanceMeters(here.lat, here.lng, sighting.lat, sighting.lng) > VOTE_RADIUS_M)
    ) {
      setVoting(null);
      return;
    }
    const result = await runAction(() =>
      voteOnSighting(
        { sightingId: sighting.id, vote: choice, myLat: here?.lat ?? null, myLng: here?.lng ?? null },
        demo,
      ),
    );
    setVoting(null);
    if (result.ok) onVoted(result.data, choice);
    else if (GONE.has(result.code)) onGone(sighting.id, result.code);
    else setMessage(result.code);
  }

  const distance = fix ? distanceMeters(fix.lat, fix.lng, sighting.lat, sighting.lng) : null;

  let body: React.ReactNode;
  if (demo) {
    body = (
      <>
        <p className="vote-question">{t("card.voteQuestion")}</p>
        <VoteButtons
          myVote={myVote}
          voting={voting}
          onVote={vote}
        />
        <p className="detail-hint">{t("card.demoHint")}</p>
      </>
    );
  } else if (problem === "denied") {
    body = (
      <>
        <p className="detail-note">{t("error.voteNeedsLocation")}</p>
        <p className="detail-hint">{t("error.voteLocationOffHint")}</p>
      </>
    );
  } else if (problem === "unavailable") {
    body = (
      <>
        <p className="detail-note">{t("error.voteLocationFailed")}</p>
        <button
          type="button"
          className="secondary-button"
          aria-disabled={locating || undefined}
          onClick={() => void (locating || locate())}
        >
          {locating ? t("card.locating") : t("card.tryAgain")}
        </button>
      </>
    );
  } else if (distance === null) {
    body = (
      <>
        <button
          type="button"
          className="secondary-button"
          aria-disabled={locating || undefined}
          onClick={() => void (locating || locate())}
        >
          {locating ? t("card.locating") : t("card.useLocation")}
        </button>
        <p className="detail-hint">{t("card.within1km", { limit: units.voteLimit })}</p>
      </>
    );
  } else if (distance > VOTE_RADIUS_M) {
    body = (
      <p className="detail-note">
        {t("error.voteTooFarDistance", { limit: units.voteLimit, distance: units.tooFar(distance) })}
      </p>
    );
  } else {
    body = (
      <>
        <p className="vote-question">{t("card.voteQuestion")}</p>
        <VoteButtons
          myVote={myVote}
          voting={voting}
          onVote={vote}
        />
        {myVote ? <p className="detail-hint">{t("card.switchVote")}</p> : null}
      </>
    );
  }

  return (
    <>
      {body}
      {message ? (
        <p className="form-error" role="alert">
          {t(errorKey(message), { limit: units.voteLimit })}
        </p>
      ) : null}
    </>
  );
}

function VoteButtons({
  myVote,
  voting,
  onVote,
}: {
  myVote: VoteType | undefined;
  voting: VoteType | null;
  onVote: (choice: VoteType) => void;
}) {
  const { t } = useT();
  return (
    <div className="vote-row">
      <button
        type="button"
        className="vote vote-up"
        aria-pressed={myVote === "confirm"}
        aria-disabled={voting !== null || undefined}
        onClick={() => voting === null && onVote("confirm")}
      >
        <ChevronIcon direction="up" />
        {voting === "confirm" ? t("card.confirming") : t("card.confirm")}
      </button>
      <button
        type="button"
        className="vote vote-down"
        aria-pressed={myVote === "dispute"}
        aria-disabled={voting !== null || undefined}
        onClick={() => voting === null && onVote("dispute")}
      >
        <ChevronIcon direction="down" />
        {voting === "dispute" ? t("card.disputing") : t("card.dispute")}
      </button>
    </div>
  );
}

function OwnSighting({
  sighting,
  onDeleted,
}: Pick<Props, "sighting" | "onDeleted">) {
  const { t } = useT();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<ErrorCode | null>(null);
  const demo = useDemo();

  async function remove() {
    setBusy(true);
    setMessage(null);
    const result = await runAction(() => deleteSighting(sighting.id, demo));
    setBusy(false);
    if (result.ok) onDeleted(sighting.id);
    else setMessage(result.code);
  }

  return (
    <>
      {confirming ? (
        <div className="confirm-row">
          <p>{t("card.deleteQuestion")}</p>
          <button
            type="button"
            className="danger-button"
            aria-disabled={busy || undefined}
            onClick={() => void (busy || remove())}
          >
            {busy ? t("card.deleting") : t("card.delete")}
          </button>
          {/* Focus lands here when the question appears: the safe choice. */}
          <button
            type="button"
            className="secondary-button"
            data-focus-first
            aria-disabled={busy || undefined}
            onClick={() => busy || setConfirming(false)}
          >
            {t("card.cancel")}
          </button>
        </div>
      ) : (
        <button type="button" className="secondary-button" onClick={() => setConfirming(true)}>
          {t("card.deleteButton")}
        </button>
      )}
      {message ? (
        <p className="form-error" role="alert">
          {t(errorKey(message))}
        </p>
      ) : null}
    </>
  );
}
