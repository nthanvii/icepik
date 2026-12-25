"use client";

// Leaflet's styles first: globals.css changes some of them.
import "leaflet/dist/leaflet.css";
import "@/app/globals.css";
import type { User } from "@supabase/supabase-js";
import {
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { photosAvailable } from "@/app/actions/photos";
import { photosOn } from "@/lib/features";
import { BackSteps, useBackLayers, type BackStep } from "@/lib/use-back-layers";
import {
  CUSTOM_PLACES_MAX,
  PLACE_NAME_MAX,
  addCustomPlace,
  closeRightsCard,
  rememberSetupDone,
  shorten,
  savePlace,
  useBackgroundMotion,
  useKeepNotices,
  useRightsCard,
  useCustomPlaces,
  useLocationAnswer,
  useSavedPlaces,
  useSetupDone,
  type PlaceName,
} from "@/lib/device-storage";
import { pressedSoonAfter, usePressUnderPhoto } from "@/lib/double-press";
import { useAlertSettings } from "@/lib/alerts/client";
import { alertCategory, METERS_PER_MILE } from "@/lib/alerts/strings";
import { errorKey, type ErrorCode } from "@/lib/errors";
import { formatAlertDistance } from "@/lib/i18n/format";
import { currentUnits, useUnits } from "@/lib/units";
import { t as translateNow, type MessageKey, type Values } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { useAlertsUpkeep, type OpenRequest } from "@/lib/alerts/upkeep";
import { ONE_MILE_M, distanceMeters } from "@/lib/geo";
import { CARD, cardBox, growFromPin, shrinkToPin } from "@/lib/card-motion";
import { useLater, type Later } from "@/lib/later";
import { readLayout, useLayout } from "@/lib/layout";
import { photoAccessFor } from "@/lib/photo-access";
import { anySpotIn, ROAD_RANGE_M, setTileTemplate, snapToPinnable, type SnapResult } from "@/lib/pinnable";
import {
  clockTime,
  sightingSummary,
  sightingTitle,
  statusLabel,
  statusOf,
  timeAgo,
  type Sighting,
  type Status,
  type VoteType,
} from "@/lib/sightings";
import { clientCode, useClient } from "@/lib/supabase/client-code";
import { projectFor } from "@/lib/supabase/config";
import { useLiveSightings } from "@/lib/use-live-sightings";
import { useMyActivity } from "@/lib/use-my-activity";
import { useMyPosition } from "@/lib/use-my-position";
import { useProfileAvatar } from "@/lib/avatar";
import { AccountStarter } from "./account-starter";
import { BrandLogo } from "./brand-logo";
import { DEMO_AREA, useDemo } from "./demo-context";
import {
  ReportForm,
  RightsResources,
  SettingsDialog,
  SetupScreen,
  reportCode,
  rightsCode,
  settingsCode,
} from "./dialogs";
import { LavaLamp, LavaToggle } from "./lava-lamp";
import {
  ArrowIcon,
  ChevronIcon,
  CloseIcon,
  DocumentIcon,
  LocateIcon,
  MinusIcon,
  PlaceIcon,
  PlusIcon,
  ReportsIcon,
  SearchIcon,
  ShieldIcon,
  StatusIcon,
} from "./icons";
import { LeafletContext, type LeafletCode } from "./map-code";
import { loadOutline } from "./map-files";
import { shortPlaceName } from "./map-pins";
import type { SettingsProps } from "./settings-dialog";
import type { SettingsTab } from "./settings-tabs";
import { ProfileAvatar } from "./profile-avatar";
import { PROFILE_MENU_ID, ProfileMenu } from "./profile-menu";
import { SightingCard } from "./sighting-card";
import type {
  Bounds,
  MapApi,
  MapPlace,
  MapView,
  Padding,
  Point,
} from "./sightings-map";

// What /api/search returns for each place (OpenStreetMap's own fields).
type SearchResult = {
  display_name: string;
  lat: string;
  lon: string;
  category?: string | null;
  type?: string | null;
  addresstype?: string | null;
  place_rank?: number | null;
  // [south, north, west, east]
  boundingbox?: string[] | null;
};

// The searched place on the map. `large`: a city, a region or a big park,
// too big to put a pin at its center.
type SearchedPlace = Point & { label: string; large: boolean };

// Kinds of place that are areas, not spots: settlements and regions.
const AREA_TYPES = new Set([
  "administrative",
  "archipelago",
  "borough",
  "city",
  "city_district",
  "country",
  "county",
  "district",
  "hamlet",
  "island",
  "islet",
  "locality",
  "municipality",
  "neighbourhood",
  "province",
  "quarter",
  "region",
  "state",
  "suburb",
  "town",
  "village",
]);
// Longer than this on a side, a search result is an area (a big park, an
// airport). Addresses, streets and buildings are far smaller; OpenStreetMap
// can give a station or a campus about 1–2 km.
const LARGE_AREA_M = 2000;

// Judged from OpenStreetMap's type for the place and its bounding box.
function isLargeArea(item: SearchResult) {
  if (typeof item.place_rank === "number" && item.place_rank <= 16) return true;
  if (
    (item.category === "place" || item.category === "boundary") &&
    (AREA_TYPES.has(item.type ?? "") || AREA_TYPES.has(item.addresstype ?? ""))
  )
    return true;
  const box = item.boundingbox?.map(Number);
  if (!box || box.length !== 4 || !box.every(Number.isFinite)) return false;
  const [south, north, west, east] = box;
  const middle = (south + north) / 2;
  const tall = distanceMeters(south, west, north, west);
  const wide = distanceMeters(middle, west, middle, east);
  return Math.max(tall, wide) > LARGE_AREA_M;
}

const SNAP_FAILED: Record<Extract<SnapResult, { ok: false }>["reason"], ErrorCode> = {
  "none-nearby": "spotNone",
  unavailable: "spotCheckFailed",
  outside: "outsideServiceArea",
};

// Where ICE works (lib/service-area.ts). Its outline is a download of its own
// (map-files.ts); this waits for it.
const loadServiceArea = () => loadOutline().then((outline) => outline.inServiceArea);
// Before a pin goes near a spot, the map shows it at least this close, so the
// check reads the same map data the map is showing.
const DETAIL_ZOOM = 16;

// What the screen looked like when "Submit a report" was tapped. Cancel puts
// it back. Kept in memory only.
type ReportSnapshot = {
  view: MapView | null;
  selectedId: string | null;
  groupIds: string[] | null;
  panelOpen: boolean | null;
  query: string;
  searchResult: SearchedPlace | null;
  results: SearchResult[];
  searchError: boolean;
  noResults: boolean;
};

// Choosing a spot on the map: for a new report, or for a saved place (home,
// work, or a new place to name).
type Picking = "report" | PlaceName | "custom" | null;

// A message at the top of the screen: the key of its text and the values to
// fill in, so it follows a change of language while it shows. A string is a
// finished text from elsewhere (the demo's opening notice, other files' notices).
type NoticeMessage = { key: MessageKey; values?: Values };
type Notice = string | NoticeMessage;
const msg = (key: MessageKey, values?: Values): NoticeMessage => ({ key, values });
const noticeSignature = (notice: Notice) => (typeof notice === "string" ? notice : JSON.stringify(notice));

// Home or work from a search for a whole city or area: tap it instead.
const largeAreaFor = (name: PlaceName): MessageKey =>
  name === "home" ? "error.largeAreaHome" : "error.largeAreaWork";

const placesFull = () => msg("error.placesFull", { max: CUSTOM_PLACES_MAX });
// Named places listed in the side panel; the rest are in Settings.
const PANEL_PLACES = 3;

const STATUSES: Status[] = ["verified", "unverified", "disputed"];

// How close the map flies in when the person's location first arrives: a city.
const CITY_ZOOM = 13;
// The setup's location step shows the person where they are: the label over
// the blue dot, and how long the map shows it before the setup comes back.
const LOCATION_PREVIEW_MS = 6000;

// Phones: how long + and − stay after a tap on the map, or after their last use.
const ZOOM_SHOWN_MS = 5000;
// Phones: how long the map stands still before "Submit a report" opens up again.
const ROAM_REST_MS = 500;
// How long "Submit a report" waits for the account at most.
const ACCOUNT_WAITS_MS = 1000;

// The phone layout in globals.css: a tab bar, and sheets that cover the map.
function isPhone() {
  return readLayout() === "phone";
}

type Edge = "top" | "right" | "bottom" | "left";

// Everything that can float over the map on phones and tablets. globals.css
// gives each one a --map-edge: the side of the map it takes up there.
const MAP_COVERS =
  ".rail, .search, .map-shell > .detail-card, .map-controls, .report-button, .pick-banner, .leaflet-control-attribution";

// Phones and tablets: a point is shown in the part of the map that nothing
// floats over. Pins are drawn above their point, so this leaves room for
// one: 88px above the point and 32px on either side.
function compactPadding(): Padding {
  const map = document.querySelector(".map")?.getBoundingClientRect();
  if (!map) return { paddingTopLeft: [32, 96 + 88], paddingBottomRight: [32, 96] };

  const taken: Record<Edge, number> = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const element of document.querySelectorAll<HTMLElement>(MAP_COVERS)) {
    const style = getComputedStyle(element);
    const edge = style.getPropertyValue("--map-edge").trim() as Edge;
    if (!(edge in taken) || style.visibility === "hidden") continue;
    // The card may still be growing out of its pin: what counts is its place.
    const box = element.matches(CARD) ? cardBox(element) : element.getBoundingClientRect();
    const overMap =
      box.width > 0 &&
      box.height > 0 &&
      box.left < map.right &&
      box.right > map.left &&
      box.top < map.bottom &&
      box.bottom > map.top;
    if (!overMap) continue;
    const depth = {
      top: box.bottom - map.top,
      right: map.right - box.left,
      bottom: map.bottom - box.top,
      left: box.right - map.left,
    }[edge];
    taken[edge] = Math.max(taken[edge], depth);
  }

  let left = taken.left + 32;
  let right = taken.right + 32;
  let top = taken.top + 88;
  let bottom = taken.bottom + 8;
  // A window too small to leave any room: Leaflet can't fit a point into
  // nothing, so let it use the whole map.
  if (map.width - left - right < 64) left = right = 16;
  if (map.height - top - bottom < 64) top = bottom = 16;
  return { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom] };
}

function inBounds(point: Point, bounds: Bounds) {
  return (
    point.lat >= bounds.south &&
    point.lat <= bounds.north &&
    point.lng >= bounds.west &&
    point.lng <= bounds.east
  );
}

// For the terms (map-code.tsx), which reach this screen's files through this one.
export { loadMapFilesAhead } from "./map-files";

// The map. Its code may still be on its way while React prepares this screen
// out of sight (icepik-app.tsx); it is here before the screen is shown.
function MapWhenHere(props: ComponentProps<LeafletCode["SightingsMap"]>) {
  const code = use(LeafletContext);
  return code && <code.SightingsMap {...props} />;
}

export function MapApp() {
  const { t, tp, tr } = useT();
  const units = useUnits();
  const sightingCount = (count: number) => tp("map.sightingCount", count);
  const placeName = (name: PlaceName) => t(`place.${name}`);
  // The demo at /demo has its own database (demo-context.tsx).
  const demo = useDemo();
  const connected = projectFor(demo).configured;
  const supabase = useClient(demo);
  // undefined until the saved session (if any) has been read.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // New pins from Realtime, for the in-app notice (set further down).
  const newSightingRef = useRef<((sighting: Sighting) => void) | null>(null);
  const { sightings, loadState, now, upsert, remove, reload, live, lastSync } = useLiveSightings(
    demo,
    supabase,
    (sighting) => newSightingRef.current?.(sighting),
  );
  const activity = useMyActivity(supabase, user?.id ?? null);
  // Whether this server can store and show photos (not on Vercel's preview
  // deployments, which have no secret key). null until asked. Where photos
  // are switched off (lib/features.ts; on /demo, "demoPhotos"), nothing is
  // asked, and the report form shows no photo line or button.
  const [photoServer, setPhotoServer] = useState<boolean | null>(null);
  useEffect(() => {
    if (!supabase || !photosOn(demo)) return;
    let cancelled = false;
    photosAvailable(demo)
      .then((on) => {
        if (!cancelled) setPhotoServer(on);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [supabase, demo]);
  const places = useSavedPlaces();
  const customPlaces = useCustomPlaces();
  // A new place being named before it's saved.
  const [naming, setNaming] = useState<(Point & { name: string }) | null>(null);
  const namingOpener = useRef<HTMLElement | null>(null);
  // On phones a sighting card can cover the map buttons.
  const [controlsCovered, setControlsCovered] = useState(false);
  // The setup (setup-screen.tsx): it opens by itself until it's been finished
  // or skipped once on this device, and from Settings. null: not opened or
  // closed in this visit, so storage decides.
  const setupDone = useSetupDone();
  const [setupOpen, setSetupOpen] = useState<boolean | null>(null);
  const setupDue = setupOpen ?? setupDone === false;
  // It shows once its code is here (dialogs.tsx). On a first visit that is
  // there already, unless the terms took no time.
  const setupHere = useLater(settingsCode) !== null;
  const setupShowing = setupDue && setupHere;
  useEffect(() => {
    if (!setupDue || setupHere) return;
    let cancelled = false;
    // Couldn't be downloaded: the map goes on without it, and it opens at the
    // next visit.
    settingsCode.load().catch(() => !cancelled && setSetupOpen(false));
    return () => {
      cancelled = true;
    };
  }, [setupDue, setupHere]);
  // While it's open, its location step asks for location, not the map.
  const me = useMyPosition(setupDue);
  const locationAnswer = useLocationAnswer();
  const mapApi = useRef<MapApi>(null);
  // Center on the person's first position once, unless they're already
  // looking at something else; and after the re-center button, once it's known.
  const centeredOnMe = useRef(false);
  const centerOnMeNext = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Counts the times a sighting was chosen, so even choosing the same one
  // again brings its pin back into view.
  const [revealCount, setRevealCount] = useState(0);
  const [groupIds, setGroupIds] = useState<string[] | null>(null);
  const [modal, setModal] = useState<"rights" | "settings" | null>(null);
  // The moving background behind Log in and Save account: off for good from
  // Settings, or paused for now with its button.
  const backgroundMotion = useBackgroundMotion();
  const [lavaPaused, setLavaPaused] = useState(false);
  const [picking, setPicking] = useState<Picking>(null);
  // Home or work started at a searched place: where it goes until "Save"
  // (a tap moves it), and the place's name. Kept in memory only.
  const [placeDraft, setPlaceDraft] = useState<(Point & { label: string }) | null>(null);
  const [draft, setDraft] = useState<Point | null>(null);
  const [reportFormOpen, setReportFormOpen] = useState(false);
  // A report started at a searched place: its name, and the pinnable spot
  // nearest it (where the pin goes back to from the form's search icon).
  const [reportSearch, setReportSearch] = useState<{ label: string; spot: Point } | null>(null);
  // A spot is being checked before the pin goes there.
  const [checkingSpot, setCheckingSpot] = useState(false);
  // Counts placements: a check that a newer one (or Cancel) overtook is dropped.
  const placeSeq = useRef(0);
  const reportSnapshot = useRef<ReportSnapshot | null>(null);
  // The map view Cancel puts back, once the restored state has rendered.
  const viewToRestore = useRef<MapView | null>(null);
  const [restoreTick, setRestoreTick] = useState(0);
  // null until the user toggles it: CSS then shows the panel on desktop and
  // hides it on phones, so neither layout flashes the wrong state on load.
  const [panelOpen, setPanelOpen] = useState<boolean | null>(null);
  const layout = useLayout();
  // Phones and tablets: a tab bar or rail with Home in it, and docked panes.
  const compact = layout !== "desktop";
  const [starterHidden, setStarterHidden] = useState(false);
  // The part of the map on screen, once the map has loaded.
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Which notice is showing, where code needs to know: the demo's opening one.
  const [noticeKind, setNoticeKind] = useState<"demo-about" | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const mainRef = useRef<HTMLElement>(null);

  // The dialog on screen, if any. The report form's layer is hidden while its
  // pin is moved on the map, and then it isn't one.
  const reportShown = reportFormOpen && draft !== null && picking !== "report";
  // A report starting at a searched place, still checking its spot.
  const lonelyCheck = checkingSpot && !picking && !reportFormOpen;
  // The setup steps aside (its layer is hidden, its state kept) while a
  // place is chosen on the map and while it shows the person's location.
  const [preview, setPreview] = useState<"moving" | "shown" | null>(null);
  const setupShown = setupShowing && !modal && !reportFormOpen && !picking && !naming && preview === null;
  const dialog = modal ?? (reportShown ? "report" : setupShown ? "setup" : null);
  // The tab's title names the dialog on screen, never a place or a sighting
  // (it shows in tabs and history).
  const pageTitleKey: MessageKey =
    modal === "settings"
      ? demo ? "page.titleSettingsDemo" : "page.titleSettings"
      : modal === "rights"
        ? demo ? "page.titleRightsDemo" : "page.titleRights"
        : setupShown
          ? demo ? "page.titleSetupDemo" : "page.titleSetup"
          : demo ? "page.titleDemo" : "page.title";
  useEffect(() => {
    const title = t(pageTitleKey);
    // React writes the page's own title once more when it has taken over the
    // whole page, which can be after a dialog opened: put this one back.
    const observer = new MutationObserver(() => {
      if (document.title !== title) setTitle();
    });
    const setTitle = () => {
      document.title = title;
      observer.takeRecords(); // Not its own change.
    };
    setTitle();
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [pageTitleKey, t]);
  // Why the setup's "Show where I am" couldn't show the dot on the map.
  const [setupLocationProblem, setSetupLocationProblem] = useState<"outside" | "demo" | null>(null);
  // "Show where I am" in the setup is waiting for the position.
  const previewWanted = useRef(false);
  const previewPoint = useRef<Point | null>(null);
  // The pointer is over the banner, or the keyboard is in it: the setup
  // waits, so there's time to read and act.
  const [previewHeld, setPreviewHeld] = useState(false);
  // While a dialog shows, everything behind it is inert: Tab stays in the
  // dialog layer (and the account set-up message, which sits above it). On
  // phones Know Your Rights is a tab, and the tab bar beside it stays in reach.
  const railInert = dialog !== null && !(dialog === "rights" && layout === "phone");
  // The control that opened the dialog, to go back to when it closes.
  const dialogOpener = useRef<HTMLElement | null>(null);
  // Where focus goes when the dialog closes, instead of its opener.
  const focusAfterDialog = useRef<string | null>(null);
  // Where focus goes when a dialog shows again: the report form after moving
  // its pin, the setup after placing a place or showing the person's location.
  const focusInDialog = useRef<string | null>(null);
  // The row or pin that opened the alert card, to go back to when it closes.
  const cardOpener = useRef<HTMLElement | null>(null);
  // Upright phones: the Reports sheet covers the whole map. The map, its pins
  // and buttons are then out of the Tab order, since nobody can see them.
  const [sheetCovers, setSheetCovers] = useState(false);
  // Whether the map has keyboard focus (the banner then says to press Enter).
  const [mapKeyboardFocus, setMapKeyboardFocus] = useState(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  // A search that found nothing. Nothing shows for it; screen readers hear it.
  const [noResults, setNoResults] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchedPlace | null>(null);
  const searchForm = useRef<HTMLFormElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const resultsOpen = results.length > 0 || searchError || noResults;

  // The saved session is this device's account. Keep up with sign-ins,
  // sign-outs and token refreshes.
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  // A notice stays 20 seconds (it was 6: too short to read for many people).
  // WCAG 2.2.1, without a pause button: the time stops while the pointer is
  // over it or focus is in it, and for good once it's tapped or clicked.
  // Settings' "Keep messages until I close them" turns the time limit off.
  // Its close button, Escape in it, or a swipe sideways closes it at once.
  const NOTICE_MS = 20000;
  const keepNotices = useKeepNotices();
  const rightsCard = useRightsCard();
  const keepNoticesRef = useRef(keepNotices);
  useEffect(() => {
    keepNoticesRef.current = keepNotices;
    if (keepNotices) window.clearTimeout(noticeTimer.current);
  }, [keepNotices]);
  // Tapped or clicked: this notice stays until it's closed or replaced.
  const noticeKept = useRef(false);
  // The message on screen, and a pending re-show of it (see showNotice).
  const noticeNow = useRef("");
  const noticeAgain = useRef<number | undefined>(undefined);
  const startNoticeTimer = useCallback(() => {
    window.clearTimeout(noticeTimer.current);
    if (keepNoticesRef.current || noticeKept.current) return;
    noticeTimer.current = window.setTimeout(() => {
      noticeNow.current = "";
      setNotice(null);
    }, NOTICE_MS);
  }, []);
  const showNotice = useCallback(
    (message: Notice, kind: "demo-about" | null = null) => {
      noticeKept.current = false;
      setNoticeKind(kind);
      window.clearTimeout(noticeAgain.current);
      const signature = noticeSignature(message);
      if (noticeNow.current === signature) {
        // The same message again (a second pin refused in a row): screen
        // readers only announce a change, so it goes away for a moment first.
        setNotice(null);
        noticeAgain.current = window.setTimeout(() => setNotice(message), 150);
      } else setNotice(message);
      noticeNow.current = signature;
      startNoticeTimer();
    },
    [startNoticeTimer],
  );
  // The demo says what it is when it opens.
  useEffect(() => {
    if (demo) showNotice(msg("demo.about"), "demo-about");
  }, [demo, showNotice]);

  // Said once each time the list stops being live, not again until it's
  // back. Only after a first load: before that there's nothing out of date.
  const lostSaid = useRef(false);
  useEffect(() => {
    if (live) lostSaid.current = false;
    else if (lastSync && !lostSaid.current) {
      lostSaid.current = true;
      showNotice(msg("error.connectionLost"));
    }
  }, [live, lastSync, showNotice]);

  // "Try again" after the list couldn't load. The button goes once the list
  // shows, so focus moves to the list's heading instead of the page.
  const [retrying, setRetrying] = useState(false);
  async function retryLoad() {
    if (retrying) return;
    setRetrying(true);
    await reload();
    setRetrying(false);
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.getElementById("nearby-title")?.focus();
    });
  }

  // Push alerts (lib/alerts): on the real map only, never on /demo.
  const alertSettings = useAlertSettings();
  const [openRequest, setOpenRequest] = useState<OpenRequest | null>(null);
  useAlertsUpkeep({
    enabled: !demo,
    on: alertSettings.on,
    lastLocation: alertSettings.lastLocation,
    turnedOffReason: alertSettings.turnedOffReason,
    position: me.position,
    places,
    customPlaces,
    onNotice: showNotice,
    onOpen: setOpenRequest,
  });
  // A new sighting within the alert distance of the live position shows a
  // notice once, while ICEPik is open. Nothing is sent anywhere.
  const alertsLatest = useRef({
    position: me.position,
    nearMeInApp: alertSettings.nearMeInApp,
    distanceMiles: alertSettings.distanceMiles,
    posts: activity.posts,
  });
  useEffect(() => {
    alertsLatest.current = {
      position: me.position,
      nearMeInApp: alertSettings.nearMeInApp,
      distanceMiles: alertSettings.distanceMiles,
      posts: activity.posts,
    };
  });
  const notifiedIds = useRef(new Set<string>());
  useEffect(() => {
    if (demo) return;
    newSightingRef.current = (sighting) => {
      if (notifiedIds.current.has(sighting.id)) return;
      notifiedIds.current.add(sighting.id);
      // A moment later, so a pin this person just posted counts as theirs
      // (the form's onSent).
      window.setTimeout(() => {
        const { position, nearMeInApp, distanceMiles, posts } = alertsLatest.current;
        if (!nearMeInApp || !position || posts.has(sighting.id)) return;
        const meters = distanceMeters(position.lat, position.lng, sighting.lat, sighting.lng);
        if (meters > distanceMiles * METERS_PER_MILE) return;
        showNotice(
          msg("alerts.inAppNotice", { category: alertCategory(sighting.category), distance: formatAlertDistance(meters, currentUnits()) }),
        );
      }, 1500);
    };
    return () => {
      newSightingRef.current = null;
    };
  }, [demo, showNotice]);
  const holdNotice = () => window.clearTimeout(noticeTimer.current);
  const releaseNotice = () => startNoticeTimer();
  const noticeBox = useRef<HTMLDivElement>(null);
  // Where focus was before it went into the notice: it goes back there when
  // the notice closes.
  const focusBeforeNotice = useRef<HTMLElement | null>(null);
  function dismissNotice() {
    window.clearTimeout(noticeTimer.current);
    window.clearTimeout(noticeAgain.current);
    const hadFocus = noticeBox.current?.contains(document.activeElement) ?? false;
    noticeNow.current = "";
    setNotice(null);
    if (hadFocus) {
      const back = focusBeforeNotice.current;
      window.requestAnimationFrame(() => focusFirst([back, "#main"]));
    }
  }
  // A finger or pen on the notice: a tap keeps it; a swipe sideways of more
  // than 4rem closes it (the close button does the same in one tap, WCAG
  // 2.5.1). The notice follows the finger and fades; let go short of that
  // and it goes back.
  const noticeSwipe = useRef<{ id: number; x: number; dx: number } | null>(null);
  function resetNoticeSwipe() {
    noticeSwipe.current = null;
    // Without the mark, the notice glides back (globals.css).
    noticeBox.current?.removeAttribute("data-swiping");
    noticeBox.current?.style.removeProperty("translate");
    noticeBox.current?.style.removeProperty("opacity");
  }
  function onNoticePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!notice || (event.target as Element).closest("button")) return;
    noticeSwipe.current = { id: event.pointerId, x: event.clientX, dx: 0 };
  }
  function onNoticePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const swipe = noticeSwipe.current;
    if (!swipe || swipe.id !== event.pointerId || event.pointerType === "mouse") return;
    swipe.dx = event.clientX - swipe.x;
    const box = event.currentTarget;
    box.setAttribute("data-swiping", "");
    box.style.translate = `${swipe.dx}px 0`;
    box.style.opacity = String(Math.max(0.25, 1 - Math.abs(swipe.dx) / 240));
  }
  function onNoticePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const swipe = noticeSwipe.current;
    if (!swipe || swipe.id !== event.pointerId) return;
    const far = Math.abs(swipe.dx) > 64;
    resetNoticeSwipe();
    if (far) return dismissNotice();
    if (Math.abs(swipe.dx) < 8) {
      noticeKept.current = true;
      holdNotice();
    }
  }

  // The report is over (posted, or the person went to a sighting near it):
  // leave everything where it is now.
  const endReport = useCallback(() => {
    placeSeq.current++;
    reportSnapshot.current = null;
    setCheckingSpot(false);
    setPicking(null);
    setDraft(null);
    setReportFormOpen(false);
    setReportSearch(null);
  }, []);

  const { onPhotoOpen, isStrayPress } = usePressUnderPhoto();

  // Cancel, in any of its forms (the form's Cancel and close buttons, the
  // banner's Cancel, Escape): nothing is sent, and the map, the search and the
  // pins go back to how they were before "Submit a report" was tapped.
  const cancelReport = useCallback(() => {
    const snapshot = reportSnapshot.current;
    // Focus goes back to "Submit a report", not to a card Cancel brings back.
    if (document.querySelector('.modal-layer[data-kind="report"]:not([hidden])')) {
      focusAfterDialog.current = ".report-button";
    } else if (document.activeElement?.closest(".pick-banner")) {
      // The banner and its focused Cancel button go away.
      window.requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(".report-button:not([inert])")?.focus(),
      );
    }
    endReport();
    if (!snapshot) return;
    setSelectedId(snapshot.selectedId);
    setGroupIds(snapshot.groupIds);
    setPanelOpen(snapshot.panelOpen);
    setQuery(snapshot.query);
    setSearchResult(snapshot.searchResult);
    setResults(snapshot.results);
    setSearchError(snapshot.searchError);
    setNoResults(snapshot.noResults);
    // The map moves back after this state has rendered, so nothing that
    // reacts to it (a restored search moves the map) can move it again.
    viewToRestore.current = snapshot.view;
    setRestoreTick((tick) => tick + 1);
  }, [endReport]);

  // React runs the map's own effects before this one, so the view is last.
  useEffect(() => {
    const view = viewToRestore.current;
    viewToRestore.current = null;
    if (view) mapApi.current?.restoreView(view);
  }, [restoreTick]);

  // The screen as it is now, for a spot check that finishes after it changed.
  const latestScreen = useRef({ searchResult, modal, naming, picking, reportFormOpen });
  useEffect(() => {
    latestScreen.current = { searchResult, modal, naming, picking, reportFormOpen };
  });

  // Focus the first of these that is on screen and can take focus.
  function focusFirst(candidates: (HTMLElement | string | null)[]) {
    for (const candidate of candidates) {
      const element =
        typeof candidate === "string" ? document.querySelector<HTMLElement>(candidate) : candidate;
      if (
        element?.isConnected &&
        element.getClientRects().length &&
        getComputedStyle(element).visibility !== "hidden" &&
        !element.closest("[inert]")
      ) {
        element.focus({ preventScroll: true });
        return;
      }
    }
  }

  // The map takes Enter to place a pin at its center (onMapKeyDown).
  function focusMap() {
    window.requestAnimationFrame(() => focusFirst([".map-shell .leaflet-container"]));
  }

  // In the first moments a press may have to wait: for a dialog's code, or for
  // the saved account. The last press counts, and only until the person presses
  // or types something else, or goes Back (backPressed) or to the search with
  // Ctrl+K, so that nothing opens over what they went on to do.
  const waiting = useRef<AbortController | null>(null);
  function startWaiting() {
    waiting.current?.abort();
    const wait = new AbortController();
    const since = performance.now();
    const goOn = (event: Event) => {
      // The second press of a double press belongs to the first. The profile
      // menu has closed, so it lands on whatever was under it.
      if (event.type === "click" && pressedSoonAfter(since, event)) {
        event.preventDefault();
        return event.stopPropagation();
      }
      // Tab and the arrows only move about.
      if (event instanceof KeyboardEvent && !["Escape", "Enter", " "].includes(event.key)) return;
      wait.abort();
    };
    for (const type of ["click", "input", "keydown"]) {
      window.addEventListener(type, goOn, { capture: true, signal: wait.signal });
    }
    waiting.current = wait;
    return wait;
  }
  // What a wait was for, or why it ends without it; nothing if it was over.
  function endWaiting(wait: AbortController | null, then: () => void) {
    if (!wait || wait.signal.aborted) return;
    wait.abort();
    then();
  }
  const sayNotLoaded = () => showNotice(msg(navigator.onLine ? "error.generic" : "error.offline"));

  // Runs `open` once a dialog's code is here (dialogs.tsx): mostly at once.
  function whenHere(code: Later<unknown>, open: () => void) {
    if (code.get()) {
      waiting.current?.abort();
      return open();
    }
    const wait = startWaiting();
    code.load().then(
      () => endWaiting(wait, open),
      () => endWaiting(wait, sayNotLoaded),
    );
  }

  // Open a dialog, remembering the control that opened it. tab: the tab
  // Settings opens on, focused.
  function openModal(kind: "rights" | "settings", opener?: HTMLElement, tab?: SettingsTab) {
    setProfileMenu(null);
    if (!dialog) {
      const active = opener ?? document.activeElement;
      dialogOpener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    const code = kind === "rights" ? rightsCode : settingsCode;
    // The profile menu closes at once: focus waits on its button.
    if (!code.get()) opener?.focus();
    whenHere(code, () => {
      if (tab) {
        setSettingsTab(tab);
        // The tab on tablets and desktop; the section's heading on phones.
        focusInDialog.current = `#settings-tab-${tab}, #settings-pane-title`;
      }
      setModal(kind);
    });
  }

  // The profile menu: the Settings button's picture opens it, with the
  // account and the sections of Settings. Holds the button that opened it.
  const [profileMenu, setProfileMenu] = useState<HTMLElement | null>(null);
  const avatar = useProfileAvatar(user);
  function toggleProfileMenu(button: HTMLElement) {
    setProfileMenu((open) => (open === button ? null : button));
  }
  const closeProfileMenu = useCallback(
    (refocus: boolean) => {
      if (refocus) profileMenu?.focus();
      setProfileMenu(null);
    },
    [profileMenu],
  );
  // The tab Settings opens on.
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("account");
  // Settings at a tab, with the tab focused (from the profile menu, or "more
  // places" in the side panel).
  function openSettingsAt(tab: SettingsTab, opener?: HTMLElement) {
    openModal("settings", opener ?? profileMenu ?? undefined, tab);
  }

  // Whether the report form has anything entered (report-form.tsx).
  const reportTyped = useRef(false);
  const setReportTyped = useCallback((typed: boolean) => {
    reportTyped.current = typed;
  }, []);
  // While the report is being posted, Close, Escape and Back don't close it.
  const [reportBusy, setReportBusy] = useState(false);

  // What closing Settings must ask first: set while a recovery key is on
  // screen (it's shown only once), otherwise null.
  const closeGuard = useRef<string | null>(null);
  const setCloseGuard = useCallback((question: string | null) => {
    closeGuard.current = question;
  }, []);
  // While that key is being made, in Settings or the setup, Close, Escape and
  // Back do nothing: it's only in the answer (account-recovery.tsx).
  const [keyBusy, setKeyBusy] = useState(false);
  // Close, Escape and a click outside the dialog.
  function closeModal() {
    if (keyBusy) return;
    if (closeGuard.current && !window.confirm(closeGuard.current)) return;
    closeGuard.current = null;
    setModal(null);
  }

  // Settings opens over a spot being chosen on the map too. What the person
  // goes on to from there takes its place. false: they keep their report.
  function endChoosing() {
    if (reportFormOpen && reportTyped.current && !window.confirm(translateNow("report.discard"))) return false;
    endReport();
    setNaming(null);
    setPlaceDraft(null);
    return true;
  }

  // The setup (setup-screen.tsx), from Settings: it takes Settings' place.
  function openSetup() {
    if (!endChoosing()) return;
    setModal(null);
    setSetupLocationProblem(null);
    setSetupOpen(true);
  }

  // Finished, or closed early: either way it doesn't open by itself again on
  // this device. Opened by itself, it leaves focus at the start of the map.
  function finishSetup() {
    if (!dialogOpener.current) focusAfterDialog.current = "#main";
    rememberSetupDone();
    setSetupOpen(false);
    setSetupLocationProblem(null);
  }

  // Close and Escape. Like Settings, it asks first while a recovery key is on
  // screen (Save account, in the Account step).
  function closeSetup() {
    if (keyBusy) return;
    if (closeGuard.current && !window.confirm(closeGuard.current)) return;
    closeGuard.current = null;
    finishSetup();
  }

  // The setup's "Show where I am": ask for the position if it isn't known yet,
  // then show it on the map (startPreview).
  function showMyLocation() {
    setSetupLocationProblem(null);
    if (me.position) return void startPreview(me.position);
    previewWanted.current = true;
    me.locate();
  }

  // Whether that button is still on screen. If not, the person went on while
  // the position or the covered places were loading.
  const setupAtLocation = () =>
    document.querySelector('.modal-layer[data-kind="setup"]:not([hidden]) [data-setup-location]') !== null;

  // The setup steps aside, the map centers on the person, and the blue dot
  // pops out with "This is your location". Then the setup comes back.
  async function startPreview(position: Point) {
    const covered = await loadServiceArea()
      .then((inArea) => inArea(position))
      .catch(() => true);
    if (!covered) return setSetupLocationProblem("outside");
    // The demo stays on its sample sightings (DEMO_AREA).
    const [[south, west], [north, east]] = DEMO_AREA;
    const inDemo =
      position.lat >= south && position.lat <= north && position.lng >= west && position.lng <= east;
    if (demo && !inDemo) return setSetupLocationProblem("demo");
    if (!setupAtLocation()) return;
    centeredOnMe.current = true;
    previewPoint.current = position;
    // The banner's button takes focus while the setup is away.
    focusAfterDialog.current = ".pick-banner .primary-button";
    setPreviewHeld(false);
    setPreview("moving");
  }

  // Back to the setup, where "Show where I am" was.
  const endPreview = useCallback(() => {
    focusInDialog.current = "[data-setup-location]";
    previewPoint.current = null;
    setPreviewHeld(false);
    setPreview(null);
  }, []);

  // Once the banner is on screen (the map is measured around it), center the
  // map on the person, then show the label.
  useEffect(() => {
    if (preview !== "moving") return;
    let gone = false;
    const frame = window.requestAnimationFrame(() => {
      const point = previewPoint.current;
      if (!point || !mapApi.current) return;
      const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      void mapApi.current.centerOn(point, mapPadding(), 15, animate).then(() => {
        if (!gone) setPreview("shown");
      });
    });
    return () => {
      gone = true;
      window.cancelAnimationFrame(frame);
    };
  }, [preview]);

  // The setup comes back by itself a few seconds after the label shows,
  // unless the pointer or the keyboard is in the banner.
  useEffect(() => {
    if (preview !== "shown" || previewHeld) return;
    const timer = window.setTimeout(endPreview, LOCATION_PREVIEW_MS);
    return () => window.clearTimeout(timer);
  }, [preview, previewHeld, endPreview]);

  // A place chosen on the map from the setup: when it's saved (or not), the
  // setup comes back with focus on the button that chose it.
  function pickPlaceFromSetup(name: PlaceName | "custom") {
    focusInDialog.current = `[data-setup-pick="${name}"]`;
    pickPlace(name);
  }

  // Phones: + and − after a tap on the map, and while they're in use.
  const [zoomShown, setZoomShown] = useState(false);
  const zoomTimer = useRef<number | undefined>(undefined);
  function showZoom() {
    setZoomShown(true);
    window.clearTimeout(zoomTimer.current);
    zoomTimer.current = window.setTimeout(() => setZoomShown(false), ZOOM_SHOWN_MS);
  }
  useEffect(() => () => window.clearTimeout(zoomTimer.current), []);

  // Phones: "Submit a report" is only its + while the person moves the map.
  const [roaming, setRoaming] = useState(false);
  const roamTimer = useRef<number | undefined>(undefined);
  function roam(moving: boolean) {
    window.clearTimeout(roamTimer.current);
    if (moving) setRoaming(true);
    else roamTimer.current = window.setTimeout(() => setRoaming(false), ROAM_REST_MS);
  }
  useEffect(() => () => window.clearTimeout(roamTimer.current), []);

  // Upright phones: a message docked at the bottom of the map (choosing a spot,
  // the setup's "Show where I am") lifts the map buttons above it.
  const docked = picking !== null || preview !== null;
  useEffect(() => {
    const shell = mainRef.current;
    const banner = docked ? document.querySelector<HTMLElement>(".pick-banner:not(.place-form)") : null;
    if (!shell || !banner) return;
    const observer = new ResizeObserver(() => shell.style.setProperty("--dock", `${banner.offsetHeight + 8}px`));
    observer.observe(banner);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--dock");
    };
  }, [docked]);

  // Close the alert card. If focus was in it, go back to the row or pin that
  // opened it, or else to the map.
  function closeCard(close: () => void) {
    const card = document.querySelector<HTMLElement>(CARD);
    if (card && cardPoint) shrinkToPin(card, () => mapApi.current?.pinInWindow(cardPoint) ?? null);
    const wasInCard = Boolean(card?.contains(document.activeElement));
    const opener = cardOpener.current;
    cardOpener.current = null;
    close();
    if (wasInCard) {
      window.requestAnimationFrame(() => {
        focusFirst([opener, ".map-shell .leaflet-container"]);
        if (opener?.closest(".panel-cards")) opener.scrollIntoView({ block: "nearest" });
      });
    }
  }

  // The list is back where it was when the card opened (same commit, before
  // it's painted).
  const listScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (selectedId || groupIds || listScroll.current === null) return;
    const list = document.getElementById("panel-cards");
    if (list?.getClientRects().length) list.scrollTop = listScroll.current;
    listScroll.current = null;
  }, [selectedId, groupIds]);

  // Pick-mode keyboard: Enter or Space on the focused map places the pin (or
  // the place) at the map's center. The arrow keys move the map first.
  function onMapKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target as HTMLElement;
    // Pins and clusters are Tab stops with role="button", but Leaflet only
    // listens for clicks on them: Enter and Space click them, as on a button.
    if (target.classList?.contains("leaflet-marker-icon") && target.getAttribute("role") === "button") {
      event.preventDefault();
      target.click();
      return;
    }
    if (!target.classList?.contains("leaflet-container")) return;
    if (!picking && !naming) return;
    const center = mapApi.current?.center();
    if (!center) return;
    event.preventDefault();
    place(center);
  }

  // Escape closes one thing at a time, the top one first: a dialog, the
  // report form, the place being named, choosing a spot, then a card.
  function closeTop(event?: KeyboardEvent) {
    if (profileMenu) closeProfileMenu(true);
    else if (modal) closeModal();
    else if (setupShown) closeSetup();
    else if (preview) endPreview();
    else if (reportShown) {
      // Something entered isn't thrown away by one key press. The form's
      // Cancel and Close buttons are clear choices, so they don't ask.
      // Not while it's being posted: it closes by itself when it's done.
      if (reportBusy) return;
      if (!reportTyped.current || window.confirm(translateNow("report.discard"))) cancelReport();
    }
    // A report starting at a searched place, still checking its spot.
    else if (lonelyCheck) cancelReport();
    else if (naming) closeNaming();
    else if (picking) {
      // A photo that waited for the form opens with it, at once. The browser
      // would close it again with this same key press.
      if (picking === "report") event?.preventDefault();
      leavePicking();
    } else if (selectedId) closeCard(() => setSelectedId(null));
    else if (groupIds) closeCard(() => setGroupIds(null));
  }
  const onEscape = useEffectEvent(closeTop);
  // Ctrl+K (Cmd+K on a Mac) goes to the search box, with a keyboard, on
  // tablets and desktop. Not while a dialog or the profile menu is open.
  const onSearchShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (dialog || profileMenu || readLayout() === "phone") return;
    const input = searchInput.current;
    if (!input?.getClientRects().length || input.closest("[inert]")) return;
    if (getComputedStyle(input).visibility === "hidden") return;
    event.preventDefault();
    waiting.current?.abort();
    input.focus();
    input.select();
  });

  // Back (the phone's, the installed app's or the browser's) does what
  // Escape does, but first goes one view back inside a dialog, and then also
  // closes search results and, on phones, the Reports sheet. Only
  // with nothing open does it leave ICEPik (lib/use-back-layers.ts).
  const [backSteps, setBackSteps] = useState<BackStep[]>([]);
  const registerBackStep = useCallback((step: BackStep) => {
    setBackSteps((steps) => [...steps, step]);
    return () => setBackSteps((steps) => steps.filter((other) => other !== step));
  }, []);
  // Only the steps of the dialog on screen; none while the profile menu is
  // over it.
  const liveSteps = profileMenu ? [] : backSteps.filter((step) => step.layer === dialog);
  function backPressed() {
    waiting.current?.abort();
    if (keyBusy) return;
    const step = liveSteps.reduce<BackStep | null>((top, s) => (top && top.seq > s.seq ? top : s), null);
    if (step) return step.run();
    if (profileMenu || modal || setupShowing || preview || reportShown || lonelyCheck || naming || picking || selectedId || groupIds)
      return closeTop();
    if (resultsOpen) return closeResults();
    if (layout === "phone" && panelOpen) setPanelOpen(false);
  }
  const backDepth =
    [
      profileMenu,
      modal,
      setupShowing,
      preview,
      reportShown || lonelyCheck,
      naming,
      picking,
      selectedId || groupIds,
      resultsOpen,
      // Phones only: on tablets the list is docked open, not a layer.
      layout === "phone" && panelOpen === true,
    ].filter(Boolean).length + liveSteps.length;
  useBackLayers(backDepth, backPressed);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // Not while an input method is composing a word (Escape then cancels
      // the word, not the report), and not for a held key's repeats, which
      // would close layer after layer.
      if (event.isComposing || event.keyCode === 229) return;
      const k = event.key.toLowerCase() === "k";
      if (k && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) return onSearchShortcut(event);
      if (event.key !== "Escape" || event.repeat) return;
      // A photo shown large, or the question before posting, is closed by the
      // browser itself (its modal dialog), wherever focus is: only that, not
      // the report or card.
      if (document.querySelector("dialog[open]")) return;
      onEscape(event);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const closeResults = useCallback(() => {
    setResults([]);
    setSearchError(false);
    setNoResults(false);
  }, []);

  // Focus follows the dialogs: into one when it opens, and back to the
  // control that opened it when it closes. If that control is gone or hidden,
  // the nearest one that does the same job.
  // null at first, so a dialog that's open from the start (the setup) takes
  // focus too.
  const previousDialog = useRef<typeof dialog>(null);
  const onDialogChange = useEffectEvent(() => {
    const before = previousDialog.current;
    previousDialog.current = dialog;
    if (dialog === before) return;

    if (dialog) {
      const into = focusInDialog.current;
      focusInDialog.current = null;
      const section = document.querySelector<HTMLElement>(".modal-layer:not([hidden]) .modal");
      const target = (into && section?.querySelector<HTMLElement>(into)) || section;
      target?.focus({ preventScroll: true });
      return;
    }

    // The report form hid to let its pin move: the map takes focus, so the
    // pin can be placed with the keyboard, and "Move pin" gets it back after.
    if (before === "report" && reportFormOpen) {
      focusInDialog.current = ".spot-row .text-button";
      focusMap();
      return;
    }

    // Focus moved on by itself (a tab in the tab bar closed the dialog):
    // leave it there.
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected && !active.closest(".modal-layer"))
      return;

    const fallbacks: Record<string, string[]> = {
      settings: [".rail-settings", ".panel-settings"],
      rights: [".rail-rights", ".rights-card .link-button"],
      setup: [".rail-settings", ".panel-settings"],
      // Posting, or choosing a sighting near the spot, opens its card.
      report: [".detail-card .icon-button", ".report-button"],
    };
    const candidates: (HTMLElement | string | null)[] = [
      focusAfterDialog.current,
      before === "report" ? null : dialogOpener.current,
      ...(fallbacks[before ?? ""] ?? []),
    ];
    focusAfterDialog.current = null;
    dialogOpener.current = null;
    window.requestAnimationFrame(() => focusFirst(candidates));
  });
  useEffect(() => {
    onDialogChange();
  }, [dialog, reportFormOpen]);

  // Phones: the account set-up message can cover "Submit a report". While it
  // does, the button is out of the Tab order, like the map buttons under a card.
  const starterShown = Boolean(supabase && user === null && !starterHidden);
  const [starterCovers, setStarterCovers] = useState(false);
  useEffect(() => {
    const measure = () => {
      const starter = document.querySelector(".starter")?.getBoundingClientRect();
      const button = document.querySelector(".report-button")?.getBoundingClientRect();
      setStarterCovers(
        Boolean(
          starter &&
            button?.width &&
            starter.left <= button.left &&
            starter.right >= button.right &&
            starter.top <= button.top &&
            starter.bottom >= button.bottom,
        ),
      );
    };
    const frame = window.requestAnimationFrame(measure);
    const starter = document.querySelector(".starter");
    const observer = new ResizeObserver(measure);
    if (starter) observer.observe(starter);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [starterShown, layout, picking, selectedId, groupIds]);

  // The map element belongs to the map component: mark it here.
  useEffect(() => {
    document.querySelector(".map-shell > .map")?.toggleAttribute("inert", sheetCovers);
  }, [sheetCovers]);

  // While the map waits for a spot, focusing it reads the banner's words.
  const waitingForSpot = picking !== null && naming === null;
  useEffect(() => {
    const container = document.querySelector(".map-shell .leaflet-container");
    if (!container) return;
    if (waitingForSpot) container.setAttribute("aria-describedby", "pick-help");
    else container.removeAttribute("aria-describedby");
  }, [waitingForSpot]);

  // A click or tap anywhere outside the search box closes its results. Listen
  // in the capture phase so the map can't swallow the event first.
  useEffect(() => {
    if (!resultsOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!searchForm.current?.contains(event.target as Node)) closeResults();
    }

    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [resultsOpen, closeResults]);

  const selected = selectedId ? (sightings.find((s) => s.id === selectedId) ?? null) : null;

  // The open card's sighting left the map while it was open: it expired, or
  // was taken down, here or somewhere else. Say so, instead of the card just
  // vanishing (gone() and deleted() have their own message), and if focus was
  // in it, take it back to the pin or row that opened it.
  const saidGone = useRef<string | null>(null);
  const onSelectedGone = useEffectEvent(() => {
    const opener = cardOpener.current;
    cardOpener.current = null;
    setSelectedId(null);
    if (saidGone.current !== selectedId) showNotice(msg("error.selectedSightingGone"));
    if (document.activeElement === document.body) {
      window.requestAnimationFrame(() => focusFirst([opener, ".map-shell .leaflet-container"]));
    }
  });
  // Before it's painted, so on tablets the list comes back where it was.
  useLayoutEffect(() => {
    if (selectedId && !selected) onSelectedGone();
  }, [selectedId, selected]);
  const group = groupIds ? sightings.filter((s) => groupIds.includes(s.id)) : [];

  // The alert card grows out of its pin, or out of the first of a group's, and
  // goes back into it (lib/card-motion.ts, closeCard). Not when a report is
  // picked from a group's card: that one just gives way.
  const cardPoint: Point | null = selected ?? (group.length > 1 ? group[0] : null);
  const cardKey = selected ? selected.id : group.length > 1 ? "group" : null;
  const lastCard = useRef<string | null>(null);
  const onCardShown = useEffectEvent(() => {
    const before = lastCard.current;
    lastCard.current = cardKey;
    const card = document.querySelector<HTMLElement>(CARD);
    if (!card || !cardPoint || before === "group") return;
    growFromPin(card, () => mapApi.current?.pinInWindow(cardPoint) ?? null);
  });
  useLayoutEffect(() => {
    onCardShown();
  }, [cardKey]);
  // Phones start with the list closed, everything else with it open. Desktop
  // leaves an untouched panel to CSS ("auto"); phones and tablets always say
  // which it is, so the tabs know what's showing.
  const panelShown = panelOpen ?? layout !== "phone";
  const panelState =
    panelOpen === null && !compact ? "auto" : panelShown ? "open" : "closed";

  // Desktop: the search block and the Nearby card under it read as one card
  // (globals.css). Two small adjustments keep it that way. A scrollbar that
  // takes room (Windows, or macOS set to always show them) widens the list
  // outwards by its width, so the cards stay as wide as the block. And the
  // two shadows, which meet just above the join, have to meet on a row of
  // screen pixels, or the row between them shows lighter or darker: the join
  // goes on a whole CSS pixel (--join-nudge), and the block's shadow is cut
  // where the list's edge lands on screen (--join-cut). Written in the next
  // frame, after the sizes they read have settled.
  useEffect(() => {
    if (layout !== "desktop") return;
    const panel = document.querySelector<HTMLElement>(".panel");
    const search = searchForm.current;
    const list = document.getElementById("panel-cards");
    if (!panel || !search || !list) return;
    let frame = 0;
    function adjust() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        list!.style.setProperty("--list-scrollbar", `${list!.offsetWidth - list!.clientWidth}px`);
        const ratio = window.devicePixelRatio || 1;
        const nudged = parseFloat(panel!.style.getPropertyValue("--join-nudge")) || 0;
        const bottom = search!.getBoundingClientRect().bottom;
        const join = bottom - nudged;
        const nudge = Math.max(0, Math.ceil(join - 0.01) - join);
        // Layout rounds positions to 1/64 px, so the join read back can be a
        // hair off what was asked: close enough is left alone, or the panel
        // (whose height the nudge changes) would be resized every frame.
        const moved = Math.abs(nudge - nudged) >= 1 / 32;
        if (moved) panel!.style.setProperty("--join-nudge", `${nudge.toFixed(3)}px`);
        // The list's top edge, 2px above the join, rounded down to a row of
        // screen pixels as the browser clips it there.
        const edge = ((moved ? join + nudge : bottom) - 2) * ratio;
        const cut = Math.max(0, (edge - Math.floor(edge + 0.01)) / ratio);
        search!.style.setProperty("--join-cut", `${cut.toFixed(3)}px`);
      });
    }
    adjust();
    const observer = new ResizeObserver(adjust);
    observer.observe(search);
    observer.observe(list);
    window.addEventListener("resize", adjust);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", adjust);
      panel.style.removeProperty("--join-nudge");
      search.style.removeProperty("--join-cut");
      list.style.removeProperty("--list-scrollbar");
    };
  }, [layout]);

  // Upright phones: whether the Reports sheet covers the whole map.
  // Measured after each render that can change it, and on resize.
  useEffect(() => {
    const measure = () => {
      const panel = document.querySelector(".panel")?.getBoundingClientRect();
      const map = document.querySelector(".map")?.getBoundingClientRect();
      setSheetCovers(
        Boolean(
          panelState === "open" &&
            panel &&
            map &&
            panel.left <= map.left + 1 &&
            panel.right >= map.right - 1 &&
            panel.top <= map.top + 1 &&
            panel.bottom >= map.bottom - 1,
        ),
      );
    };
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [panelState, layout]);


  // Move a chosen sighting's pin out from under its card. This waits until
  // the card has rendered, because the card's size decides where the pin
  // can show.
  const revealSelected = useEffectEvent(() => {
    if (selected) mapApi.current?.showPoint(selected, mapPadding());
  });
  useEffect(() => {
    if (revealCount) revealSelected();
  }, [revealCount]);

  // covered: false somewhere the map doesn't go (lib/service-area.ts), where
  // it stays put.
  const onMyPosition = useEffectEvent((position: Point, covered: boolean) => {
    if (!mapApi.current) return;
    const forSetup = previewWanted.current;
    previewWanted.current = false;
    if (forSetup && setupAtLocation()) {
      // Found for the setup's "Show where I am".
      centeredOnMe.current = true;
      void startPreview(position);
    } else if (centerOnMeNext.current) {
      centerOnMeNext.current = false;
      centeredOnMe.current = true;
      if (covered) mapApi.current.centerOn(position, mapPadding(), 15);
      else showNotice(msg("error.locationOutside"));
    } else if (!centeredOnMe.current) {
      // The first position: from the whole country, fly to the person's city.
      // Not in the demo, which stays on its sample sightings.
      centeredOnMe.current = true;
      const busy = selectedId || groupIds || searchResult || picking || naming || mapApi.current.moved();
      if (!busy && covered && !demo) mapApi.current.centerOn(position, mapPadding(), CITY_ZOOM);
    }
  });
  useEffect(() => {
    const position = me.position;
    if (!position || !mapApi.current) return;
    // The screen can change while this waits, so it is looked at afterwards.
    void loadServiceArea()
      .then((inArea) => inArea(position))
      .catch(() => true)
      .then((covered) => onMyPosition(position, covered));
  }, [me.position]);

  // The re-center button was used before the position was known, and it
  // can't be: say why.
  // On phones and tablets the card is docked beside or under the map, and it
  // grows after it opens (the vote buttons arrive once the person's position
  // is known). Keep its pin in view when it does.
  useEffect(() => {
    if (!selectedId || !compact) return;
    const card = document.querySelector(CARD);
    if (!card) return;
    const observer = new ResizeObserver(() => revealSelected());
    observer.observe(card);
    return () => observer.disconnect();
  }, [selectedId, compact]);

  // Whether the open card covers the map buttons (phones). Measured after the
  // card has rendered, and again when the window changes size.
  useEffect(() => {
    const measure = () => {
      const open = document.querySelector<HTMLElement>(CARD);
      const card = open ? cardBox(open) : null;
      const controls = document.querySelector(".map-controls")?.getBoundingClientRect();
      setControlsCovered(
        Boolean(
          card &&
            controls &&
            card.left < controls.right &&
            card.right > controls.left &&
            card.top < controls.bottom &&
            card.bottom > controls.top,
        ),
      );
    };
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [selectedId, groupIds]);

  const onLocationStatus = useEffectEvent(() => {
    // The setup's Location step says why itself.
    if (me.status === "denied" || me.status === "unavailable") previewWanted.current = false;
    if (!centerOnMeNext.current) return;
    if (me.status === "denied") showNotice(msg("error.locationDenied"));
    else if (me.status === "unavailable") showNotice(msg("error.locationUnavailable"));
    else return;
    centerOnMeNext.current = false;
  });
  useEffect(() => {
    onLocationStatus();
  }, [me.status]);

  async function centerOnMe() {
    const position = me.position;
    if (position) {
      const covered = await loadServiceArea()
        .then((inArea) => inArea(position))
        .catch(() => true);
      if (!covered) return showNotice(msg("error.locationOutside"));
      return mapApi.current?.centerOn(position, mapPadding(), 15);
    }
    if (me.status === "denied") return showNotice(msg("error.locationDenied"));
    centerOnMeNext.current = true;
    // Asks first if the browser hasn't been allowed; the line says why.
    me.locate();
  }

  function togglePanel() {
    const opening = !(panelOpen ?? !isPhone());
    // Hidden cards keep their scroll position. Start from the top, so the
    // list of sightings is what shows first.
    if (opening) document.getElementById("panel-cards")?.scrollTo(0, 0);
    setPanelOpen(opening);
  }

  // The Reports button. On desktop it shows and hides the panel. On phones
  // and tablets it's a tab next to Home: it always opens the list, from the
  // top, over whatever else was open.
  function openReports() {
    if (!compact) return togglePanel();
    setModal(null);
    closeResults();
    // On tablets a sighting's card takes the list's place: back to the list.
    if (layout === "tablet") {
      setSelectedId(null);
      setGroupIds(null);
    }
    listScroll.current = null;
    document.getElementById("panel-cards")?.scrollTo(0, 0);
    setPanelOpen(true);
  }

  // The Home tab (phones and tablets): just the map.
  function goHome() {
    setModal(null);
    setPanelOpen(false);
    if (layout === "tablet") {
      setSelectedId(null);
      setGroupIds(null);
    }
  }

  // Keep the floating panel and the detail card from covering a point the map
  // is asked to show.
  function mapPadding(): Padding {
    if (readLayout() !== "desktop") return compactPadding();

    const shell = document.querySelector(".map-shell")?.getBoundingClientRect();
    const panel = document.querySelector(".panel-cards");
    const card = document.querySelector<HTMLElement>(CARD);
    const detail = card ? cardBox(card) : null;
    if (!shell) return { paddingTopLeft: [48, 96], paddingBottomRight: [48, 48] };

    // The list's right edge: its cards plus 0.75rem, as before its scroll
    // area grew to hold their shadow (globals.css). The margin pulls that
    // area back to the cards' edge.
    const style = panel ? getComputedStyle(panel) : null;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const left =
      panel && style && style.visibility !== "hidden"
        ? panel.getBoundingClientRect().right + parseFloat(style.marginRight) + 0.75 * rem - shell.left
        : 0;
    const right = detail ? shell.right - detail.left : 0;
    return { paddingTopLeft: [left + 48, 96], paddingBottomRight: [right + 48, 48] };
  }

  // Open a sighting's card and bring its pin into view.
  function selectSighting(id: string) {
    // Tablets: the card takes the list's place, and the list forgets how far
    // down it was. Keep that, to put back when the card closes.
    const list = document.getElementById("panel-cards");
    if (!selectedId && !groupIds && list?.getClientRects().length) listScroll.current = list.scrollTop;
    const active = document.activeElement;
    cardOpener.current =
      active instanceof HTMLElement &&
      active !== document.body &&
      !active.closest(".detail-card, .modal-layer")
        ? active
        : null;
    setSelectedId(id);
    setGroupIds(null);
    setRevealCount((count) => count + 1);
  }

  function showSighting(id: string) {
    selectSighting(id);
    // On phones the panel covers the map, so get it out of the way.
    if (isPhone()) setPanelOpen(false);
  }

  // A tapped alert: once the pins have loaded, open its sighting as tapping
  // its pin does, or show where it was if it's gone.
  const openRequested = useEffectEvent((request: OpenRequest) => {
    if (sightings.some((s) => s.id === request.id)) return showSighting(request.id);
    void mapApi.current?.focusSpot(request, mapPadding(), DETAIL_ZOOM);
    showNotice(msg("alerts.sightingGone"));
  });
  const handledOpen = useRef<OpenRequest | null>(null);
  useEffect(() => {
    if (!openRequest || openRequest === handledOpen.current || loadState !== "ready") return;
    handledOpen.current = openRequest;
    openRequested(openRequest);
  }, [openRequest, loadState]);

  function showPoints(points: Point[]) {
    if (isPhone()) setPanelOpen(false);
    mapApi.current?.showPoints(points, mapPadding());
  }

  function nearPlace(place: Point) {
    return sightings.filter((s) => distanceMeters(place.lat, place.lng, s.lat, s.lng) <= ONE_MILE_M);
  }

  // A saved place and the sightings within a mile of it.
  function showPlace(place: Point) {
    setModal(null);
    showPoints([place, ...nearPlace(place)]);
  }

  // "Submit a report" pressed before the saved account could be read: it waits
  // for a second at most.
  const accountWait = useRef<AbortController | null>(null);
  function waitForAccount() {
    const wait = startWaiting();
    accountWait.current = wait;
    window.setTimeout(() => endWaiting(wait, sayAccountNotReady), ACCOUNT_WAITS_MS);
    clientCode.load().catch(() => endWaiting(wait, sayNotLoaded));
  }
  const onAccountRead = useEffectEvent(() => endWaiting(accountWait.current, startReport));
  const accountRead = user !== undefined;
  useEffect(() => {
    if (accountRead) onAccountRead();
  }, [accountRead]);

  function sayAccountNotReady() {
    setStarterHidden(false);
    showNotice(msg("error.accountNotReady"));
  }

  function startReport() {
    if (!connected) return showNotice(msg("error.notConnected"));
    if (user === undefined) return waitForAccount();
    if (!user) return sayAccountNotReady();
    // Tapped again while it checks the spot near a searched place: stop.
    if (checkingSpot) return cancelReport();
    whenHere(reportCode, beginReport);
  }

  function beginReport() {
    // Remember the screen as it is now, for Cancel.
    reportSnapshot.current = {
      view: mapApi.current?.view() ?? null,
      selectedId,
      groupIds,
      panelOpen,
      query,
      searchResult,
      results,
      searchError,
      noResults,
    };
    // A place was searched for, and the search box still shows it (text typed
    // since then, without choosing a result, doesn't count): start there.
    if (searchResult && query === searchResult.label) return void reportAtSearchedPlace(searchResult);
    setSelectedId(null);
    setGroupIds(null);
    setDraft(null);
    setReportFormOpen(false);
    setPicking("report");
    if (isPhone()) setPanelOpen(false);
    // The button goes away: the map takes focus, ready for Enter.
    focusMap();
  }

  // The pinnable spot nearest a point: on land, near a road or path, on the
  // grid pins are rounded to. The map first shows the point in detail.
  // "refused": there's no such spot (the notice says why). "stale": a newer
  // placement or Cancel overtook this check.
  // isCurrent: whether the screen is still the one the check was for, once it
  // has finished (a check can take a few seconds on a slow connection).
  async function checkSpot(
    point: Point,
    isCurrent: () => boolean,
  ): Promise<Point | "refused" | "stale"> {
    const seq = ++placeSeq.current;
    setCheckingSpot(true);
    let result: SnapResult;
    try {
      const inArea = await loadServiceArea();
      if (seq !== placeSeq.current) return "stale";
      // Outside the places ICE works: say so before showing the spot in
      // detail or reading any map data for it.
      if (!anySpotIn(point, inArea)) {
        result = { ok: false, reason: "outside" };
      } else {
        await mapApi.current?.focusSpot(point, mapPadding(), DETAIL_ZOOM);
        if (seq !== placeSeq.current) return "stale";
        result = await snapToPinnable(point, { inArea });
      }
    } catch {
      result = { ok: false, reason: "unavailable" };
    }
    if (seq !== placeSeq.current) return "stale";
    setCheckingSpot(false);
    if (!isCurrent()) return "stale";
    if (result.ok) return result.spot;
    showNotice(msg(errorKey(SNAP_FAILED[result.reason]), { distance: units.distance(ROAD_RANGE_M) }));
    return "refused";
  }

  // "Submit a report" with a place searched for: the form opens at once, with
  // the pin on the pinnable spot nearest that place, never on the place itself.
  async function reportAtSearchedPlace(place: SearchedPlace) {
    if (place.large) {
      reportSnapshot.current = null;
      // A whole country or region where ICE doesn't work: say that, not
      // "search inside it".
      const outside = await loadServiceArea()
        .then((inArea) => !anySpotIn(place, inArea))
        .catch(() => false);
      return showNotice(msg(outside ? "error.outsideServiceArea" : "error.largeArea"));
    }
    // Dropped if, meanwhile, the search changed, a dialog opened or another
    // spot is being chosen.
    const spot = await checkSpot(place, () => {
      const now = latestScreen.current;
      return (
        now.searchResult === place && !now.modal && !now.naming && !now.picking && !now.reportFormOpen
      );
    });
    if (spot === "stale") {
      reportSnapshot.current = null;
      return;
    }
    if (spot === "refused") {
      // Nothing was placed: the map goes back to how it was too.
      const view = reportSnapshot.current?.view;
      reportSnapshot.current = null;
      if (view) mapApi.current?.restoreView(view);
      return;
    }
    setSelectedId(null);
    setGroupIds(null);
    if (isPhone()) setPanelOpen(false);
    setReportSearch({ label: place.label, spot });
    setDraft(spot);
    setPicking(null);
    setReportFormOpen(true);
  }

  // A tap, a drop or Enter while choosing the report's spot.
  async function placeReportPin(point: Point) {
    const spot = await checkSpot(point, () => latestScreen.current.picking === "report");
    if (spot === "stale") return;
    // No spot: a dragged pin goes back to where it was (a new object, so the
    // map moves its marker back).
    if (spot === "refused") return setDraft((current) => (current ? { ...current } : current));
    setDraft(spot);
  }

  // The form's search icon: the pin goes back to the spot found for the
  // searched place.
  function returnToSearchedSpot() {
    if (!reportSearch) return;
    placeSeq.current++;
    setCheckingSpot(false);
    setDraft(reportSearch.spot);
  }

  // Moving the pin of an open report goes back to the form; otherwise stop.
  function leavePicking() {
    if (picking === "report" && !reportFormOpen) cancelReport();
    else if (picking === "report") backToForm();
    else {
      focusAfterBanner();
      setPlaceDraft(null);
      setPicking(null);
    }
  }

  // The banner or the naming form goes away with focus in it: focus the map,
  // not the page. The setup puts focus back itself (focusInDialog).
  function focusAfterBanner() {
    if (setupShowing || !document.activeElement?.closest(".pick-banner")) return;
    window.requestAnimationFrame(() =>
      focusFirst([".map-shell .leaflet-container", ".report-button:not([inert])"]),
    );
  }

  // Back to the form without using a new spot: a check still running for a
  // moved pin is dropped, and the pin goes back to where it was.
  function backToForm() {
    placeSeq.current++;
    setCheckingSpot(false);
    setDraft((current) => (current ? { ...current } : current));
    setPicking(null);
  }

  // A place was searched for, and the search box still shows it (text typed
  // since then, without choosing a result, doesn't count).
  const shownSearch = searchResult && query === searchResult.label ? searchResult : null;

  function pickPlace(name: PlaceName | "custom") {
    if (!endChoosing()) return;
    // Settings closes and the map waits for the spot: it takes focus.
    focusAfterDialog.current = ".map-shell .leaflet-container";
    setModal(null);
    if (isPhone()) setPanelOpen(false);
    // As the search box's star does: name the searched place.
    if (shownSearch && name === "custom") return startNaming(shownSearch, null);
    setPicking(name);
    if (!shownSearch || name === "custom") return;
    // Home or work: a whole city or area is too vague, so tap it instead.
    if (shownSearch.large) return showNotice(msg(largeAreaFor(name)));
    // The pin waits at the searched place for "Save"; a tap moves it.
    setPlaceDraft({ lat: shownSearch.lat, lng: shownSearch.lng, label: shownSearch.label });
    void mapApi.current?.focusSpot(shownSearch, mapPadding(), DETAIL_ZOOM);
    focusAfterDialog.current = ".pick-banner .primary-button";
  }

  // Home and work are kept to about 10 m, on this device only.
  function saveHomeOrWork(name: PlaceName, point: Point) {
    focusAfterBanner();
    const saved = savePlace(name, {
      lat: Math.round(point.lat * 1e4) / 1e4,
      lng: Math.round(point.lng * 1e4) / 1e4,
    });
    showNotice(
      saved ? msg(name === "home" ? "place.savedHome" : "place.savedWork") : msg("error.placeNotSaved"),
    );
    setPlaceDraft(null);
    setPicking(null);
  }

  function place(point: Point) {
    if (naming) {
      // Naming a place: a tap moves it.
      setNaming({ ...naming, lat: point.lat, lng: point.lng });
    } else if (picking === "report") {
      // Snapped to the nearest pinnable spot: show where it will really go.
      void placeReportPin(point);
    } else if (picking === "custom") {
      namingOpener.current = null;
      setNaming({ ...point, name: "" });
      setPicking(null);
    } else if (picking && placeDraft) {
      // Started at a searched place: the tap moves the pin, "Save" saves it.
      setPlaceDraft({ ...placeDraft, lat: point.lat, lng: point.lng });
    } else if (picking) {
      saveHomeOrWork(picking, point);
    }
  }

  // Name and save a place chosen on the map or from the search results.
  function saveNamedPlace(event: React.FormEvent) {
    event.preventDefault();
    if (!naming) return;
    const { status, name } = addCustomPlace(naming.name, naming);
    // A place saved without a name has none stored: it is called by its kind.
    if (status === "saved") showNotice(msg("place.savedCustom", { name: name || t("place.custom") }));
    else if (status === "limit") showNotice(placesFull());
    else showNotice(msg("error.placeNotSaved"));
    closeNaming();
  }

  // Back to where the form was opened from, so keyboard users keep their place.
  function closeNaming() {
    setNaming(null);
    const opener = namingOpener.current;
    namingOpener.current = null;
    if (!opener) return focusAfterBanner();
    // The star hides while the form is open: focus the one shown again.
    window.requestAnimationFrame(() =>
      (opener.isConnected
        ? opener
        : (document.querySelector<HTMLElement>(".search-save") ?? searchInput.current)
      )?.focus(),
    );
  }

  function nameSearchedPlace(event: React.MouseEvent<HTMLButtonElement>) {
    if (!searchResult) return;
    if (customPlaces.length >= CUSTOM_PLACES_MAX) return showNotice(placesFull());
    setPicking(null);
    setPlaceDraft(null);
    startNaming(searchResult, event.currentTarget);
  }

  // The naming form, at a searched place, with its short name filled in.
  function startNaming(place: SearchedPlace, opener: HTMLElement | null) {
    namingOpener.current = opener;
    setNaming({
      lat: place.lat,
      lng: place.lng,
      name: shorten(shortPlaceName(place.label), PLACE_NAME_MAX),
    });
  }

  // Home, work and named places as the map draws them, plus one being named.
  const mapPlaces = useMemo<MapPlace[]>(() => {
    const list: MapPlace[] = [];
    // Home or work waiting at a searched place stands in for the saved one.
    const homeOrWorkDraft = picking === "home" || picking === "work" ? picking : null;
    for (const name of ["home", "work"] as const) {
      const spot = places[name];
      if (homeOrWorkDraft === name && placeDraft) {
        const { lat, lng } = placeDraft;
        list.push({ lat, lng, key: `new-${name}`, kind: name, label: placeName(name), pending: true });
      } else if (spot) list.push({ ...spot, key: name, kind: name, label: placeName(name) });
    }
    for (const spot of customPlaces) {
      list.push({ lat: spot.lat, lng: spot.lng, key: spot.id, kind: "custom", label: spot.name || t("place.custom") });
    }
    if (naming) {
      list.push({ lat: naming.lat, lng: naming.lng, key: "new", kind: "custom", label: t("place.new"), pending: true });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placeName only reads t
  }, [places, customPlaces, naming, picking, placeDraft, t]);

  function posted(sighting: Sighting, photosFailed: boolean) {
    upsert(sighting);
    activity.addPost(sighting.id);
    endReport();
    selectSighting(sighting.id);
    showNotice(msg(photosFailed ? "notice.photosNotAdded" : "notice.posted"));
  }

  function voted(sighting: Sighting, vote: VoteType) {
    upsert(sighting);
    activity.setVote(sighting.id, vote);
    showNotice(msg(vote === "confirm" ? "notice.thanksConfirm" : "notice.thanksDispute"));
  }

  // The server's answer can come late, when another card is open: only the
  // card of the sighting that goes closes with it (onSelectedGone).
  function gone(id: string, code: ErrorCode) {
    saidGone.current = id;
    remove(id);
    showNotice(msg(errorKey(code), { limit: units.voteLimit }));
  }

  function deleted(id: string) {
    saidGone.current = id;
    remove(id);
    activity.removePost(id);
    showNotice(msg("notice.deleted"));
  }

  async function searchPlaces(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;

    // Only the latest search may show its results.
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setSearching(true);
    setSearchError(false);
    setNoResults(false);

    try {
      // In the body, not the URL, so the search never lands in request logs.
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Search failed: ${response.status}`);
      const found: SearchResult[] = await response.json();
      if (!controller.signal.aborted) {
        setResults(found);
        setNoResults(found.length === 0);
        // On a touch screen the keyboard goes down once there are results,
        // so it doesn't cover them. With none, it stays up to try again.
        if (
          found.length &&
          document.activeElement === searchInput.current &&
          window.matchMedia("(pointer: coarse)").matches
        ) {
          searchInput.current?.blur();
        }
      }
    } catch {
      if (controller.signal.aborted) return;
      setResults([]);
      setSearchError(true);
    } finally {
      if (searchAbort.current === controller) {
        searchAbort.current = null;
        setSearching(false);
      }
    }
  }

  // Stop a search still waiting for its results, so they never show up late.
  function stopSearch() {
    searchAbort.current?.abort();
    searchAbort.current = null;
    setSearching(false);
  }

  // End the search: the box empties and the searched place leaves the map.
  function endSearch() {
    stopSearch();
    setQuery("");
    setSearchResult(null);
    closeResults();
  }

  function clearSearch() {
    endSearch();
    searchInput.current?.focus();
  }

  // Escape undoes one thing at a time, the search box's first: a waiting
  // search, then the results, then the search itself. Only an Escape in an
  // empty box reaches the window's handler, which cancels placing a pin.
  function onSearchKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || event.repeat) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const inResults = (event.target as Element).closest(".search-results") !== null;

    if (searching) {
      // Keep the words, so the search can be sent again with Enter.
      stopSearch();
    } else if (resultsOpen) {
      closeResults();
      // The list is going away: don't drop focus with it.
      if (inResults) searchInput.current?.focus();
    } else if (query) {
      // Browsers differ on whether Escape empties a search box. Always do,
      // and keep focus in it when Escape came from its clear or save button.
      clearSearch();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function chooseSearchResult(item: SearchResult, event: React.MouseEvent) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setSearchResult({ lat, lng, label: item.display_name, large: isLargeArea(item) });
      // On phones the detail card would cover the place. Searched from the
      // map, the place shows on the map. Searched from the Reports sheet, the
      // sheet stays, with its list now showing the reports around the place.
      if (isPhone()) {
        setSelectedId(null);
        setGroupIds(null);
      }
    }
    setQuery(item.display_name);
    setResults([]);
    // The list is going away. Chosen with the keyboard (no clicks counted),
    // keep focus in the search box instead of losing it. Not on touch, where
    // that would open the keyboard over the map.
    if (event.detail === 0) searchInput.current?.focus();
  }

  const nearby = bounds ? sightings.filter((s) => inBounds(s, bounds)) : [];
  const counts: Record<Status, number> = { verified: 0, unverified: 0, disputed: 0 };
  nearby.forEach((s) => counts[statusOf(s)]++);
  // The side panel's "Your places": home, work, then named places.
  const placeRows: { key: string; kind: "home" | "work" | "custom"; label: string; spot: Point }[] = [];
  for (const name of ["home", "work"] as const) {
    const spot = places[name];
    if (spot) placeRows.push({ key: name, kind: name, label: placeName(name), spot });
  }
  // A few named places here; the rest are in Settings, so the sightings
  // list keeps its room.
  for (const spot of customPlaces.slice(0, PANEL_PLACES)) {
    placeRows.push({ key: spot.id, kind: "custom", label: spot.name || t("place.custom"), spot });
  }
  const morePlaces = customPlaces.length - PANEL_PLACES;

  // Counts only once there's something to count: "0 sightings" while
  // loading would read like an all-clear.
  const listReady = connected && loadState === "ready" && Boolean(bounds);
  let listMessage: { title: string; text?: string; retry?: boolean } | null = null;
  if (!connected) {
    listMessage = { title: t("error.listNotConnectedTitle"), text: t("error.notConnected") };
  } else if (loadState === "loading" || !bounds) {
    listMessage = { title: t("map.list.loading") };
  } else if (loadState === "error") {
    listMessage = { title: t("error.listLoadFailedTitle"), text: t("error.listLoadFailed"), retry: true };
  } else if (!nearby.length) {
    listMessage = {
      title: t("map.list.emptyTitle"),
      text: t("map.list.emptyText"),
    };
  }

  // Settings, and the setup's Log in and Save account, which are Settings'
  // own views.
  const settingsProps: SettingsProps | null = supabase
    ? {
        supabase,
        user: user ?? null,
        profile: activity.profile,
        activePosts: sightings.filter((s) => activity.posts.has(s.id)).length,
        reloadActivity: activity.reload,
        sightings,
        places,
        customPlaces,
        onPickPlace: pickPlace,
        onShowPlace: showPlace,
        onNotice: showNotice,
        onClose: () => setModal(null),
        onCloseGuard: setCloseGuard,
        onBusy: setKeyBusy,
        onOpenSetup: openSetup,
        startTab: settingsTab,
      }
    : null;

  // On a first visit to /demo, the demo's opening notice and the reason for
  // the location prompt show together, so the prompt is never unexplained.
  const noticeContent = notice
    ? typeof notice === "string"
      ? notice
      : t(notice.key, notice.values)
    : "";
  const noticeText =
    notice && noticeKind === "demo-about" && me.status === "asking"
      ? t("demo.aboutWithLocationAsk")
      : noticeContent || (me.status === "asking" && !setupShowing ? t("map.locationAsk") : "");

  return (
    <BackSteps value={registerBackStep}>
    <div className="app" data-panel={panelState} data-modal={modal ?? undefined}>
      {/* The first Tab stop. Shown only while focused; fixed, so it moves
          nothing. It focuses the main content without changing the URL. */}
      <a
        className="skip-link"
        href="#main"
        inert={dialog !== null}
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        {t("nav.skip")}
      </a>
      {/* Notices sit on top of everything (desktop: top right; tablets and
          phones: top center), outside the map and the dialogs, so their
          close button works while a dialog is open. Screen readers hear them
          from the live copy at the end. */}
      {noticeText ? (
        <div
          ref={noticeBox}
          className="notice"
          onPointerEnter={holdNotice}
          onPointerLeave={releaseNotice}
          onPointerDown={onNoticePointerDown}
          onPointerMove={onNoticePointerMove}
          onPointerUp={onNoticePointerUp}
          onPointerCancel={resetNoticeSwipe}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.repeat || !notice) return;
            // Only the notice closes, not the dialog or form under it.
            event.stopPropagation();
            dismissNotice();
          }}
          onFocus={(event) => {
            const from = event.relatedTarget;
            if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
              focusBeforeNotice.current = from;
            }
            holdNotice();
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) releaseNotice();
          }}
        >
          <p>{noticeText}</p>
          {notice ? (
            <button
              type="button"
              className="icon-button notice-close"
              aria-label={t("notice.close")}
              title={t("notice.close")}
              onClick={dismissNotice}
            >
              <CloseIcon />
            </button>
          ) : null}
        </div>
      ) : null}
      <nav className="rail" aria-label="ICEPik" inert={railInert}>
        <BrandLogo className="brand-logo brand-logo-tall" variant="tall" loading="lazy" />
        <BrandLogo className="brand-logo brand-logo-wide" loading="lazy" />

        {/* Phones and tablets only (hidden on desktop): back to just the map. */}
        <button
          type="button"
          className="rail-item rail-home"
          aria-current={compact && !panelShown && !modal ? "page" : undefined}
          onClick={goHome}
        >
          <span className="rail-icon">
            <PlaceIcon name="home" />
          </span>
          {t("nav.home")}
        </button>

        <button
          type="button"
          className="rail-item rail-reports"
          aria-expanded={panelState !== "closed"}
          aria-controls="panel-cards"
          onClick={openReports}
        >
          <span className="rail-icon">
            <ReportsIcon />
          </span>
          {t("nav.reports")}
        </button>

        <button
          type="button"
          className="rail-item rail-rights"
          aria-current={compact && modal === "rights" ? "page" : undefined}
          onClick={() => openModal("rights")}
        >
          <span className="rail-icon">
            <DocumentIcon />
          </span>
          {t("nav.rights")}
        </button>

        {/* The account's picture, in place of a gear: it opens the profile
            menu, with the sections of Settings. */}
        <button
          type="button"
          className="rail-item rail-settings"
          aria-expanded={profileMenu !== null && profileMenu.classList.contains("rail-settings")}
          aria-controls={PROFILE_MENU_ID}
          onClick={(event) => toggleProfileMenu(event.currentTarget)}
        >
          <span className="rail-icon">
            <ProfileAvatar avatar={avatar.avatar} />
          </span>
          {t("nav.settings")}
        </button>
      </nav>

      <main
        ref={mainRef}
        id="main"
        className="map-shell"
        tabIndex={-1}
        inert={dialog !== null}
        onKeyDown={onMapKeyDown}
        onFocus={(event) => {
          const target = event.target as HTMLElement;
          if (target.classList.contains("leaflet-container"))
            setMapKeyboardFocus(target.matches(":focus-visible"));
        }}
        onBlur={(event) => {
          if ((event.target as HTMLElement).classList.contains("leaflet-container"))
            setMapKeyboardFocus(false);
        }}
      >
        <h1 className="visually-hidden">{t(demo ? "map.headingDemo" : "map.heading")}</h1>
        <MapWhenHere
          ref={mapApi}
          sightings={sightings}
          settled={!connected || loadState !== "loading"}
          selectedId={selectedId}
          onSelect={selectSighting}
          onSelectGroup={(ids) => {
            setSelectedId(null);
            setGroupIds(ids);
          }}
          placing={picking !== null || naming !== null}
          draft={draft}
          onPlace={place}
          onTap={showZoom}
          onRoam={roam}
          searchResult={searchResult}
          myPosition={me.position}
          myPositionLabel={preview === "shown" ? t("map.myLocationLabel") : null}
          savedPlaces={mapPlaces}
          onViewChange={setBounds}
          // The pin check reads the very tiles the map draws with, so the
          // browser answers it from its cache.
          onVectorTiles={setTileTemplate}
          // The map keeps part of the U.S. in the part people can see.
          visibleArea={mapPadding}
          openOn={demo ? DEMO_AREA : undefined}
        />

        <div className="panel">
          {/* Phones only: Settings sits beside the search box, because the
              tab bar there holds just the three main sections. */}
          <button
            type="button"
            className="panel-settings"
            aria-label={t("map.panel.settings")}
            aria-expanded={profileMenu !== null && profileMenu.classList.contains("panel-settings")}
            aria-controls={PROFILE_MENU_ID}
            onClick={(event) => toggleProfileMenu(event.currentTarget)}
          >
            <ProfileAvatar avatar={avatar.avatar} />
          </button>

          <form
            ref={searchForm}
            className="search"
            role="search"
            onSubmit={searchPlaces}
            onKeyDown={onSearchKeyDown}
            onBlur={(event) => {
              // Where the results float over the map, they close when focus
              // moves on, as they do on a click elsewhere, so they never hide
              // the control that has focus. In the phone's Reports sheet
              // they are the sheet's content and stay.
              const next = event.relatedTarget as Node | null;
              const inSheet = layout === "phone" && panelShown;
              if (resultsOpen && next && !event.currentTarget.contains(next) && !inSheet)
                closeResults();
            }}
          >
            <div className="search-field">
              {/* Enter searches too, so keyboard users skip this button. */}
              <button
                type="submit"
                className="icon-button search-submit"
                aria-label={t("map.search.submit")}
                tabIndex={-1}
              >
                <SearchIcon />
              </button>
              <input
                ref={searchInput}
                type="search"
                // Searched addresses aren't kept in the browser's form
                // history (a shared phone would offer them to the next
                // person), and street names aren't "corrected".
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  // An emptied box ends the search, like
                  // the clear button: the place leaves the map too.
                  if (!event.target.value) endSearch();
                }}
                placeholder={t("map.search.placeholder")}
                aria-label={t("map.search.placeholder")}
                // Ctrl+K or Cmd+K comes here (onSearchShortcut).
                aria-keyshortcuts="Control+K Meta+K"
              />
              {searching ? <span className="search-status">{t("map.search.searching")}</span> : null}
              {searchResult && query === searchResult.label && !naming ? (
                <button
                  type="button"
                  className="icon-button search-save"
                  aria-label={t("map.search.saveThis")}
                  title={t("map.search.saveThis")}
                  onClick={nameSearchedPlace}
                >
                  <PlaceIcon name="custom" />
                </button>
              ) : null}
              {query ? (
                <button
                  type="button"
                  className="icon-button search-clear"
                  aria-label={t("map.search.clear")}
                  title={t("map.search.clear")}
                  onClick={clearSearch}
                >
                  <CloseIcon />
                </button>
              ) : null}

              {resultsOpen ? (
                <ul className="search-results">
                  {searchError ? (
                    <li className="search-empty">{t("error.searchUnavailable")}</li>
                  ) : noResults ? (
                    <li className="search-empty">{t("map.search.noResults")}</li>
                  ) : (
                    results.map((item) => (
                      <li key={`${item.lat},${item.lon}`}>
                        <button type="button" onClick={(event) => chooseSearchResult(item, event)}>
                          {item.display_name}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              ) : null}
            </div>
          </form>
          {/* Tells screen readers what the search is doing. */}
          <p className="visually-hidden" role="status">
            {searching
              ? t("map.search.statusSearching")
              : searchError
                ? t("error.searchUnavailable")
                : results.length
                  ? tp("map.search.statusFound", results.length)
                  : noResults
                    ? t("map.search.statusNone")
                    : ""}
          </p>

          <div id="panel-cards" className="panel-cards" inert={panelState === "closed"}>
            <section className="card nearby-card" aria-labelledby="nearby-title">
              <header className="card-head">
                <h2 id="nearby-title" tabIndex={-1}>
                  {t("map.nearby.title")}
                </h2>
                <span>
                  {!live && lastSync
                    ? t("time.notLiveUpdated", { time: clockTime(new Date(lastSync).toISOString()) })
                    : listReady
                      ? sightingCount(nearby.length)
                      : ""}
                </span>
              </header>
              <div className="report-list">
                {listMessage ? (
                  <div className="list-empty">
                    <p className="list-empty-title">{listMessage.title}</p>
                    {listMessage.text ? <p>{listMessage.text}</p> : null}
                    {listMessage.retry ? (
                      <button
                        type="button"
                        className="link-button"
                        aria-disabled={retrying || undefined}
                        onClick={() => void retryLoad()}
                      >
                        {retrying ? t("map.list.retrying") : t("map.list.retry")}
                      </button>
                    ) : null}
                    {bounds && !nearby.length && sightings.length ? (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => showPoints(sightings)}
                      >
                        {tp("map.list.showAll", sightings.length)}
                        <ArrowIcon />
                      </button>
                    ) : null}
                  </div>
                ) : (
                  nearby.map((sighting) => (
                    <SightingRow
                      key={sighting.id}
                      sighting={sighting}
                      now={now}
                      mine={activity.posts.has(sighting.id)}
                      pressed={sighting.id === selectedId}
                      onClick={() => showSighting(sighting.id)}
                    />
                  ))
                )}
              </div>
            </section>

            {placeRows.length ? (
              <section className="card" aria-labelledby="places-card-title">
                <header className="card-head">
                  <h2 id="places-card-title">{t("map.places.title")}</h2>
                  <span>{t("map.places.within", { distance: units.within(ONE_MILE_M) })}</span>
                </header>
                {placeRows.map((row) => {
                  const near = nearPlace(row.spot).length;
                  return (
                    <button key={row.key} type="button" className="place-link" onClick={() => showPlace(row.spot)}>
                      <span className="row-icon place-icon">
                        <PlaceIcon name={row.kind} />
                      </span>
                      <span className="row-text">
                        <span className="row-address">{row.label}</span>
                        <span className="row-meta">
                          {near ? tp("map.places.nearby", near) : t("map.places.none")}
                        </span>
                      </span>
                      <ChevronIcon direction="right" />
                    </button>
                  );
                })}
                {morePlaces > 0 ? (
                  <button type="button" className="link-button places-more" onClick={(event) => openSettingsAt("places", event.currentTarget)}>
                    {tp("map.places.more", morePlaces)}
                    <ArrowIcon />
                  </button>
                ) : null}
              </section>
            ) : null}

            {/* Closed for good with its X. The navigation keeps the link. */}
            {rightsCard ? (
              <section className="card rights-card" aria-labelledby="rights-card-title">
                <span className="rights-card-icon">
                  <ShieldIcon />
                </span>
                <div>
                  <h2 id="rights-card-title">{t("map.rights.title")}</h2>
                  <p>{t("map.rights.text")}</p>
                  <button type="button" className="link-button" onClick={() => openModal("rights")}>
                    {t("map.rights.view")}
                    <ArrowIcon />
                  </button>
                </div>
                <button
                  type="button"
                  className="icon-button rights-card-close"
                  aria-label={t("map.rights.close")}
                  title={t("map.rights.close")}
                  onClick={() => {
                    closeRightsCard();
                    // The card is gone: focus goes to the link that stays.
                    document.querySelector<HTMLElement>(".rail-rights")?.focus();
                  }}
                >
                  <CloseIcon />
                </button>
              </section>
            ) : null}

            <section className="card" aria-labelledby="area-title">
              <header className="card-head">
                <h2 id="area-title">{t("map.area.title")}</h2>
                <span>{listReady ? sightingCount(nearby.length) : ""}</span>
              </header>
              <ul className="area-stats">
                {STATUSES.map((status) => (
                  <li key={status}>
                    <span className={`stat-dot status-text-${status}`} />
                    {listReady ? (
                      tr("map.area.stat", { count: counts[status], status: statusLabel(status) }, { b: (chunks) => <strong>{chunks}</strong> })
                    ) : (
                      <>
                        <strong>
                          <span aria-hidden="true">–</span>
                          <span className="visually-hidden">{t("map.area.notLoaded")}</span>
                        </strong>{" "}
                        {statusLabel(status)}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        {selected ? (
          <SightingCard
            key={selected.id}
            sighting={selected}
            now={now}
            isMine={activity.posts.has(selected.id)}
            myVote={activity.votes.get(selected.id)}
            signedIn={Boolean(user)}
            onClose={() => closeCard(() => setSelectedId(null))}
            onVoted={voted}
            onGone={gone}
            onDeleted={deleted}
          />
        ) : group.length > 1 ? (
          <section className="detail-card" aria-labelledby="group-title">
            <header className="detail-head">
              <h2 id="group-title">{tp("map.group.title", group.length)}</h2>
              <button
                type="button"
                className="icon-button"
                onClick={() => closeCard(() => setGroupIds(null))}
                aria-label={t("map.group.close")}
                title={t("map.group.closeTitle")}
                aria-keyshortcuts="Escape"
              >
                <CloseIcon />
              </button>
            </header>
            <div className="group-list">
              {group.map((sighting) => (
                <SightingRow
                  key={sighting.id}
                  sighting={sighting}
                  now={now}
                  mine={activity.posts.has(sighting.id)}
                  pressed={false}
                  onClick={() => showSighting(sighting.id)}
                />
              ))}
            </div>
          </section>
        ) : null}

        {naming ? (
          <form className="pick-banner place-form" onSubmit={saveNamedPlace}>
            <label className="place-form-field">
              {t("map.naming.label")}
              <input
                value={naming.name}
                maxLength={PLACE_NAME_MAX}
                aria-describedby="place-form-tip"
                autoComplete="off"
                enterKeyHint="done"
                // An example only: the label above stays when it goes.
                placeholder={t("map.naming.placeholder")}
                // Never sent to a browser's online spellcheck: the hint
                // promises it's saved on this device only.
                spellCheck={false}
                autoFocus
                // A name filled in from the search is selected, so typing
                // replaces it instead of adding to its end.
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setNaming({ ...naming, name: event.target.value })}
              />
            </label>
            <div className="place-form-tips">
              <p id="place-form-tip">{t("map.naming.tip")}</p>
            </div>
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={closeNaming}>
                {t("map.naming.cancel")}
              </button>
              <button type="submit" className="primary-button">
                {t("map.naming.save")}
              </button>
            </div>
          </form>
        ) : picking ? (
          <div className="pick-banner">
            {/* Also the description of the map while it waits for a spot. */}
            <p id="pick-help" role="status">
              {picking === "report"
                ? checkingSpot
                  ? t("pick.hint.reportChecking")
                  : draft
                    ? t("pick.hint.reportDrag")
                    : t("pick.hint.reportTap")
                : picking === "custom"
                  ? t("pick.hint.custom")
                  : placeDraft
                    ? t(picking === "home" ? "pick.hint.goesAtHome" : "pick.hint.goesAtWork", {
                        name: shortPlaceName(placeDraft.label),
                      })
                    : t(picking === "home" ? "pick.hint.home" : "pick.hint.work")}
              <span className="visually-hidden"> {t("pick.keyboardHelp")}</span>
            </p>
            {mapKeyboardFocus ? (
              <p className="pick-key-hint" aria-hidden="true">
                {picking === "report" ? t("pick.keyHintReport") : t("pick.keyHintPlace")}
              </p>
            ) : null}
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={leavePicking}>
                {picking === "report" && reportFormOpen ? t("pick.backToForm") : t("pick.cancel")}
              </button>
              {picking === "report" && draft ? (
                <button
                  type="button"
                  className="primary-button"
                  disabled={checkingSpot}
                  onClick={() => {
                    setPicking(null);
                    setReportFormOpen(true);
                  }}
                >
                  {t("pick.useSpot")}
                </button>
              ) : null}
              {(picking === "home" || picking === "work") && placeDraft ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => saveHomeOrWork(picking, placeDraft)}
                >
                  {t(picking === "home" ? "pick.save.home" : "pick.save.work")}
                </button>
              ) : null}
            </div>
          </div>
        ) : preview ? (
          // The setup's "Show where I am": the setup is away while the map
          // shows the person where they are.
          <div
            className="pick-banner"
            onPointerEnter={() => setPreviewHeld(true)}
            onPointerLeave={() => setPreviewHeld(false)}
            onFocus={(event) => {
              if ((event.target as HTMLElement).matches(":focus-visible")) setPreviewHeld(true);
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPreviewHeld(false);
            }}
          >
            <p role="status">
              {preview === "moving" ? t("preview.moving") : t("preview.shown")}
            </p>
            <div className="form-actions">
              <button type="button" className="primary-button" onClick={endPreview}>
                {t("preview.back")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="report-button"
            data-small={(roaming && !checkingSpot) || undefined}
            onClick={startReport}
            aria-busy={checkingSpot || undefined}
            inert={sheetCovers || starterCovers}
          >
            <PlusIcon />
            {/* Starting at a searched place: the spot near it is being checked
                (Escape stops it). */}
            <span className="report-label">
              <span>
                {checkingSpot
                  ? tr("map.report.checking", {}, { sr: (chunks) => <span className="visually-hidden">{chunks}</span> })
                  : t("map.report.start")}
              </span>
            </span>
          </button>
        )}

        {/* Hidden, and out of the Tab order, while a card covers them. Out of
            the Tab order too while the phone's Reports sheet covers them. */}
        <div
          className="map-controls"
          data-covered={controlsCovered || undefined}
          inert={controlsCovered || sheetCovers || (starterCovers && layout === "phone")}
        >
          <button
            type="button"
            className="map-control"
            aria-label={t("map.controls.locate")}
            title={t("map.controls.locate")}
            aria-busy={me.status === "asking" || me.status === "finding"}
            onClick={centerOnMe}
          >
            <LocateIcon />
          </button>
          {/* On phones + and − stay out of the way until they're needed: a tap on
              the map shows them for a while (showZoom, globals.css). A pinch
              does the same, but not everyone can make one (WCAG 2.5.1). */}
          <div
            className="map-control-group"
            data-shown={zoomShown || picking !== null || undefined}
            onPointerDown={showZoom}>
            <button
              type="button"
              className="map-control"
              aria-label={t("map.controls.zoomIn")}
              title={t("map.controls.zoomIn")}
              onClick={() => mapApi.current?.zoomIn()}
            >
              <PlusIcon />
            </button>
            <button
              type="button"
              className="map-control"
              aria-label={t("map.controls.zoomOut")}
              title={t("map.controls.zoomOut")}
              onClick={() => mapApi.current?.zoomOut()}
            >
              <MinusIcon />
            </button>
          </div>
        </div>

        {/* Tells screen readers the searched place is on the map, and when a
            report starting there is checking its spot. */}
        <p className="visually-hidden" role="status">
          {searchResult && checkingSpot && !picking
            ? t("map.searchedStatus.checking")
            : searchResult
              ? t("map.searchedStatus.marked", { name: shortPlaceName(searchResult.label) })
              : ""}
        </p>
      </main>

      {reportFormOpen && draft ? (
        <div className="modal-layer" data-kind="report" role="presentation" hidden={picking === "report"}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-title"
            tabIndex={-1}
          >
            <header className="modal-head">
              <h2 id="report-title">{t("report.modalTitle")}</h2>
              <button type="button" className="icon-button" onClick={(event) => { if (!isStrayPress(event)) cancelReport(); }} disabled={reportBusy} aria-label={t("report.close")} title={t("report.closeTitle")} aria-keyshortcuts="Escape">
                <CloseIcon />
              </button>
            </header>
            <ReportForm
              point={draft}
              searched={
                reportSearch
                  ? {
                      label: reportSearch.label,
                      moved:
                        draft.lat !== reportSearch.spot.lat || draft.lng !== reportSearch.spot.lng,
                      onReturn: returnToSearchedSpot,
                    }
                  : null
              }
              sightings={sightings}
              myPosts={activity.posts}
              now={now}
              onMoveSpot={() => setPicking("report")}
              onCancel={cancelReport}
              onTyped={setReportTyped}
              onBusy={setReportBusy}
              onSent={activity.addPost}
              onPosted={posted}
              hidden={picking === "report"}
              photoAccess={photoAccessFor(user, photoServer, now)}
              onPhotoOpen={onPhotoOpen}
              isStrayPress={isStrayPress}
              onShowSighting={(id) => {
                endReport();
                showSighting(id);
              }}
            />
          </section>
        </div>
      ) : null}

      {setupShowing ? (
        // Hidden, its state kept, while it steps aside (setupShown).
        <div className="modal-layer" data-kind="setup" role="presentation" hidden={!setupShown}>
          {/* Log in and Save account only (CSS :has), as in Settings. */}
          <div className="account-logo" aria-hidden="true">
            <BrandLogo className="account-logo-image" loading="lazy" />
          </div>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="setup-title"
            // The step it opens on, read with the dialog's name.
            aria-describedby="setup-step-place"
            tabIndex={-1}
          >
            <header className="modal-head">
              <h2 id="setup-title">{t("setup.title")}</h2>
              <button type="button" className="icon-button" onClick={closeSetup} disabled={keyBusy} aria-label={t("setup.close")} title={t("setup.closeTitle")} aria-keyshortcuts="Escape">
                <CloseIcon />
              </button>
            </header>
            <SetupScreen
              settings={settingsProps}
              location={{ status: me.status, answer: locationAnswer, problem: setupLocationProblem }}
              onShowLocation={showMyLocation}
              onDeclineLocation={me.decline}
              onPickPlace={pickPlaceFromSetup}
              onFinish={finishSetup}
            />
          </section>
          {setupShown ? (
            <>
              <LavaLamp paused={!backgroundMotion || lavaPaused} />
              {backgroundMotion ? (
                <LavaToggle paused={lavaPaused} onToggle={() => setLavaPaused(!lavaPaused)} />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {modal ? (
        <div
          className="modal-layer"
          data-kind={modal}
          onClick={closeModal}
          role="presentation"
        >
          {/* Log in and Save account only (CSS :has): the logo above the
              dialog on tablets and desktop. */}
          {modal === "settings" ? (
            <div className="account-logo" aria-hidden="true">
              <BrandLogo className="account-logo-image" loading="lazy" />
            </div>
          ) : null}
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-head">
              <h2 id="modal-title">{t(modal === "rights" ? "modal.rights.title" : "modal.settings.title")}</h2>
              <button
                type="button"
                className="icon-button"
                onClick={closeModal}
                disabled={keyBusy}
                aria-label={t("modal.close")}
                title={t("modal.closeTitle")}
                aria-keyshortcuts="Escape"
              >
                <CloseIcon />
              </button>
            </header>

            {modal === "rights" ? (
              <RightsResources />
            ) : settingsProps ? (
              <SettingsDialog {...settingsProps} />
            ) : connected ? null : (
              <p>{t("error.notConnected")}</p>
            )}
          </section>
          {/* Shown only with Log in or Save account (CSS :has). */}
          {modal === "settings" ? (
            <>
              <LavaLamp paused={!backgroundMotion || lavaPaused} />
              {backgroundMotion ? (
                <LavaToggle paused={lavaPaused} onToggle={() => setLavaPaused(!lavaPaused)} />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {profileMenu ? (
        <ProfileMenu
          anchor={profileMenu}
          user={user}
          profile={avatar}
          onOpenSettings={openSettingsAt}
          onClose={closeProfileMenu}
        />
      ) : null}

      {supabase && user === null && !starterHidden ? (
        <AccountStarter
          supabase={supabase}
          onSession={setUser}
          onDismiss={() => setStarterHidden(true)}
        />
      ) : null}

      {/* The notice for screen readers. Outside the map and the dialogs, so
          it's heard even while a dialog is open (Account saved, Logged in). */}
      <p className="visually-hidden" role="status">
        {noticeText}
      </p>
    </div>
    </BackSteps>
  );
}

function SightingRow({
  sighting,
  now,
  mine,
  pressed,
  onClick,
}: {
  sighting: Sighting;
  now: number;
  mine: boolean;
  pressed: boolean;
  onClick: () => void;
}) {
  const { t } = useT();
  const status = statusOf(sighting);
  return (
    <button type="button" className="report-row" aria-pressed={pressed} onClick={onClick}>
      <span className={`row-icon status-${status}`}>
        <StatusIcon status={status} />
      </span>
      <span className="row-text">
        <span className="row-address">{sightingTitle(sighting)}</span>
        <span className="row-title">{sightingSummary(sighting)}</span>
        <span className="row-meta facts">
          <span className={`status-text-${status}`}>{statusLabel(status)}</span>{" "}
          <time dateTime={sighting.created_at}>{timeAgo(sighting.created_at, now)}</time>
          {mine ? <> <span>{t("sighting.yourPost")}</span></> : null}
        </span>
      </span>
    </button>
  );
}
