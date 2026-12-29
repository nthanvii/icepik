"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useT } from "@/lib/i18n/react";
import { CloseIcon, PlaceIcon, SearchIcon } from "./icons";
import { isLargeArea, type SearchedPlace, type SearchResult } from "./searched-place";

// What a search came to. "none" (nothing found) and "failed" have a line of
// their own in the list's place.
type Outcome = { found: SearchResult[]; problem: "none" | "failed" | null };
const NOTHING: Outcome = { found: [], problem: null };

// What a cancelled report puts back.
export type SearchSnapshot = { query: string; place: SearchedPlace | null; outcome: Outcome };

export type Search = ReturnType<typeof useSearch>;

export function useSearch() {
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState(NOTHING);
  const [searching, setSearching] = useState(false);
  // The place chosen from the results. It stays on the map while the words in
  // the box are changed.
  const [place, setPlace] = useState<SearchedPlace | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const underWay = useRef<AbortController | null>(null);

  // Stop a search still waiting for its results, so they never show up late.
  const stop = useCallback(() => {
    underWay.current?.abort();
    underWay.current = null;
    setSearching(false);
  }, []);

  const closeResults = useCallback(() => setOutcome(NOTHING), []);

  // End the search: the box empties and the searched place leaves the map.
  const end = useCallback(() => {
    stop();
    setQuery("");
    setPlace(null);
    closeResults();
  }, [stop, closeResults]);

  async function run() {
    const q = query.trim();
    if (!q) return;

    // Only the latest search may show its results.
    underWay.current?.abort();
    const controller = new AbortController();
    underWay.current = controller;
    setSearching(true);
    // The results from before stay until the new ones are there.
    setOutcome(({ found }) => ({ found, problem: null }));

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
        setOutcome({ found, problem: found.length ? null : "none" });
        // On a touch screen the keyboard goes down once there are results,
        // so it doesn't cover them. With none, it stays up to try again.
        if (
          found.length &&
          document.activeElement === input.current &&
          window.matchMedia("(pointer: coarse)").matches
        ) {
          input.current?.blur();
        }
      }
    } catch {
      if (controller.signal.aborted) return;
      setOutcome({ found: [], problem: "failed" });
    } finally {
      if (underWay.current === controller) {
        underWay.current = null;
        setSearching(false);
      }
    }
  }

  // Gives the place, if it has one on the map.
  function choose(item: SearchResult): SearchedPlace | null {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    const known = Number.isFinite(lat) && Number.isFinite(lng);
    const chosen = known ? { lat, lng, label: item.display_name, large: isLargeArea(item) } : null;
    if (chosen) setPlace(chosen);
    setQuery(item.display_name);
    closeResults();
    return chosen;
  }

  const restore = useCallback((before: SearchSnapshot) => {
    setQuery(before.query);
    setPlace(before.place);
    setOutcome(before.outcome);
  }, []);

  return {
    query,
    setQuery,
    outcome,
    searching,
    place,
    // The place, while its name is what the box says.
    shownPlace: place && query === place.label ? place : null,
    resultsOpen: outcome.found.length > 0 || outcome.problem !== null,
    input,
    run,
    stop,
    end,
    choose,
    closeResults,
    snapshot: (): SearchSnapshot => ({ query, place, outcome }),
    restore,
  };
}

export function SearchBox({
  search,
  inSheet,
  canSave,
  onSave,
  onChosen,
}: {
  search: Search;
  // In the phone's Reports sheet.
  inSheet: boolean;
  canSave: boolean;
  onSave: (event: MouseEvent<HTMLButtonElement>) => void;
  // A result with a place on the map was chosen.
  onChosen: (place: SearchedPlace) => void;
}) {
  const { t, tp } = useT();
  const { query, outcome, searching, resultsOpen, input, closeResults } = search;
  const form = useRef<HTMLFormElement>(null);

  // A click or tap anywhere outside the search box closes its results. Listen
  // in the capture phase so the map can't swallow the event first.
  useEffect(() => {
    if (!resultsOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!form.current?.contains(event.target as Node)) closeResults();
    }

    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [resultsOpen, closeResults]);

  function clear() {
    search.end();
    input.current?.focus();
  }

  // Escape undoes one thing at a time, the search box's first: a waiting
  // search, then the results, then the search itself. Only an Escape in an
  // empty box reaches the window's handler, which cancels placing a pin.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.repeat) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const inResults = (event.target as Element).closest(".search-results") !== null;

    if (searching) {
      // Keep the words, so the search can be sent again with Enter.
      search.stop();
    } else if (resultsOpen) {
      closeResults();
      // The list is going away: don't drop focus with it.
      if (inResults) input.current?.focus();
    } else if (query) {
      // Browsers differ on whether Escape empties a search box. Always do,
      // and keep focus in it when Escape came from its clear or save button.
      clear();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function choose(item: SearchResult, event: MouseEvent) {
    const chosen = search.choose(item);
    if (chosen) onChosen(chosen);
    // The list is going away. Chosen with the keyboard (no clicks counted),
    // keep focus in the search box instead of losing it. Not on touch, where
    // that would open the keyboard over the map.
    if (event.detail === 0) input.current?.focus();
  }

  return (
    <>
      <form
        ref={form}
        className="search"
        role="search"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void search.run();
        }}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          // Where the results float over the map, they close when focus
          // moves on, as they do on a click elsewhere, so they never hide
          // the control that has focus. In the phone's Reports sheet
          // they are the sheet's content and stay.
          const next = event.relatedTarget as Node | null;
          if (resultsOpen && next && !event.currentTarget.contains(next) && !inSheet) closeResults();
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
            ref={input}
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
              search.setQuery(event.target.value);
              // "No places found." was about the words from before.
              if (outcome.problem) closeResults();
              // An emptied box ends the search, like
              // the clear button: the place leaves the map too.
              if (!event.target.value) search.end();
            }}
            placeholder={t("map.search.placeholder")}
            aria-label={t("map.search.placeholder")}
            // Ctrl+K or Cmd+K comes here (map-app.tsx, onSearchShortcut).
            aria-keyshortcuts="Control+K Meta+K"
          />
          {searching ? <span className="search-status">{t("map.search.searching")}</span> : null}
          {search.shownPlace && canSave ? (
            <button
              type="button"
              className="icon-button search-save"
              aria-label={t("map.search.saveThis")}
              title={t("map.search.saveThis")}
              onClick={onSave}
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
              onClick={clear}
            >
              <CloseIcon />
            </button>
          ) : null}

          {resultsOpen ? (
            <ul role="list" className="search-results">
              {outcome.problem ? (
                <li className="search-empty">
                  {outcome.problem === "failed" ? t("error.searchUnavailable") : t("map.search.noResults")}
                </li>
              ) : (
                outcome.found.map((item) => (
                  <li key={`${item.lat},${item.lon}`}>
                    <button type="button" onClick={(event) => choose(item, event)}>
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
          : outcome.problem === "failed"
            ? t("error.searchUnavailable")
            : outcome.found.length
              ? tp("map.search.statusFound", outcome.found.length)
              : outcome.problem === "none"
                ? t("map.search.statusNone")
                : ""}
      </p>
    </>
  );
}
