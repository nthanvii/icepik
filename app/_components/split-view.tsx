"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { ChevronIcon } from "./icons";

// The app's two ways of showing a dialog in sections, first made for
// Settings and now shared with Know Your Rights. (The setup only shares the
// styles .split, .split-aside and .split-pane.) Tablets and desktop: a sidebar
// in the rail's colours with a tab per section, and the chosen section beside
// it (SplitTabs). Phones: a list of the sections, each opening as a page of
// its own with a way back (SplitList, BackLink). The dialog grid and the
// colours are in app/styles/settings.css (.split).

export type SplitItem<Id extends string> = {
  id: Id;
  label: string;
  icon: ReactNode;
  // Phones: a line under the name, saying where things stand.
  summary?: string;
};

// Up and down (or left and right) move between the tabs and show each; Home
// and End go to the ends. One Tab stop, then the open section.
export function SplitTabs<Id extends string>({
  items,
  current,
  label,
  idFor,
  paneId,
  onChoose,
}: {
  items: SplitItem<Id>[];
  current: Id;
  label: string;
  idFor: (id: Id) => string;
  paneId: string;
  onChoose: (id: Id) => void;
}) {
  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    // Alt+Left and the like are the browser's (Back).
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const at = items.findIndex((t) => t.id === current);
    const next = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const to = items[(next + items.length) % items.length].id;
    onChoose(to);
    document.getElementById(idFor(to))?.focus();
  }

  return (
    <div className="split-tabs" role="tablist" aria-orientation="vertical" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={idFor(t.id)}
          className="split-tab"
          aria-selected={t.id === current}
          aria-controls={paneId}
          tabIndex={t.id === current ? 0 : -1}
          onClick={() => onChoose(t.id)}
          onKeyDown={onKey}
        >
          <span className="icon-chip">{t.icon}</span>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// Phones: the sections as rows on --card, each with its icon, its name, a
// line on where it stands, and a chevron. rowAttr marks each row, so focus
// can come back to the one that was open.
export function SplitList<Id extends string>({
  items,
  label,
  rowAttr,
  onChoose,
}: {
  items: SplitItem<Id>[];
  label: string;
  rowAttr: string;
  onChoose: (id: Id) => void;
}) {
  return (
    <nav aria-label={label}>
      <ul className="row-list">
        {items.map((t) => (
          <li key={t.id}>
            <button type="button" className="list-row" {...{ [rowAttr]: t.id }} onClick={() => onChoose(t.id)}>
              <span className="icon-chip">{t.icon}</span>
              <span className="list-row-text">
                <span className="list-row-label">{t.label}</span>
                {t.summary ? <span className="list-row-summary">{t.summary}</span> : null}
              </span>
              <ChevronIcon direction="right" />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Phones: back to the list of sections.
export function BackLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="back-link" onClick={onClick}>
      <ChevronIcon direction="left" />
      {children}
    </button>
  );
}
