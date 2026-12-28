"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
import type { MessageKey, Values } from "@/lib/i18n/core";
import { formatList } from "@/lib/i18n/format";
import { useT, type Tags } from "@/lib/i18n/react";
import { ArrowIcon, BookIcon, ChevronIcon, FlagIcon, ScalesIcon, ShieldIcon, SignpostIcon } from "./icons";
import { BackLink, SplitList, SplitTabs, type SplitItem } from "./split-view";

// Know Your Rights: trusted resources outside ICEPik, with what each one is,
// what it offers, its languages, and what happens to your information there.
// Facts were checked against each site on 14 December 2026. Sites change:
// check a resource again before changing its text, and keep every sentence
// true of the site. Never add an id, a place or anything else to a URL.
// Links open with rel="noreferrer", so the sites aren't told the visitor
// came from ICEPik.

type Resource = {
  id: string;
  // Who runs it, as the organisation names it: never translated. The kind
  // (nonprofit, government...) is a message.
  org: string[];
  kind?: MessageKey;
  href: string;
  // Run by DHS or ICE: its privacy line stands out (and says why).
  caution?: boolean;
  // What it's for, as the card's title and the link's name.
  title: MessageKey;
  summary: MessageKey;
  finds: MessageKey[];
  languages: MessageKey;
  // What happens to your information there. Always shown.
  privacy: MessageKey;
  // Names, guides and phone numbers kept out of the translated sentences:
  // they fill {placeholders} and the <tel> and <tty> links.
  values?: Values;
};

type GroupId = "everyone" | "legal" | "report" | "situations";

type Group = {
  id: GroupId;
  title: MessageKey;
  intro?: MessageKey;
  // Phones: the line under the group's name in the list. Names what's in it.
  summary: MessageKey;
  resources: Resource[];
};

const GROUP_ICONS: Record<GroupId, ReactNode> = {
  everyone: <BookIcon />,
  legal: <ScalesIcon />,
  report: <FlagIcon />,
  situations: <SignpostIcon />,
};

// Names that stay as they are in every language: they fill placeholders.
const NAMES: Values = {
  google: "Google",
  googleAnalytics: "Google Analytics",
  linkedin: "LinkedIn",
  justice: "Justice Department",
  redCardsName: "Red Cards",
};

const GROUPS: Group[] = [
  {
    id: "everyone",
    title: "rights.everyone.title",
    summary: "rights.everyone.summary",
    intro: "rights.everyone.intro",
    resources: [
      {
        id: "nijc",
        org: ["National Immigrant Justice Center"],
        kind: "rights.kind.nonprofitChicago",
        href: "https://immigrantjustice.org/for-immigrants/know-your-rights/",
        title: "rights.nijc.title",
        summary: "rights.nijc.summary",
        finds: ["rights.nijc.find1", "rights.nijc.find2", "rights.nijc.find3", "rights.nijc.find4", "rights.nijc.find5"],
        languages: "rights.nijc.languages",
        privacy: "rights.nijc.privacy",
        values: { guide: "If You Encounter ICE" },
      },
      {
        id: "redCards",
        org: ["Immigrant Legal Resource Center"],
        kind: "rights.kind.nonprofit",
        href: "https://www.ilrc.org/redcards",
        title: "rights.redCards.title",
        summary: "rights.redCards.summary",
        finds: ["rights.redCards.find1", "rights.redCards.find2", "rights.redCards.find3", "rights.redCards.find4", "rights.redCards.find5"],
        languages: "rights.redCards.languages",
        privacy: "rights.redCards.privacy",
      },
      {
        id: "ruses",
        org: ["Immigrant Defense Project"],
        kind: "rights.kind.nonprofitNewYork",
        href: "https://www.immigrantdefenseproject.org/ice-ruses/",
        title: "rights.ruses.title",
        summary: "rights.ruses.summary",
        finds: ["rights.ruses.find1", "rights.ruses.find2", "rights.ruses.find3", "rights.ruses.find4", "rights.ruses.find5"],
        languages: "rights.ruses.languages",
        privacy: "rights.ruses.privacy",
      },
      {
        id: "directory",
        org: ["Immigration Advocates Network"],
        kind: "rights.kind.nonprofitDirectory",
        href: "https://www.immigrationadvocates.org/legaldirectory/",
        title: "rights.directory.title",
        summary: "rights.directory.summary",
        finds: ["rights.directory.find1", "rights.directory.find2", "rights.directory.find3", "rights.directory.find4"],
        languages: "rights.directory.languages",
        privacy: "rights.directory.privacy",
      },
      {
        id: "locator",
        org: ["ICE"],
        kind: "rights.kind.usGovernment",
        href: "https://locator.ice.gov/odls/",
        caution: true,
        title: "rights.locator.title",
        summary: "rights.locator.summary",
        finds: ["rights.locator.find1", "rights.locator.find2", "rights.locator.find3", "rights.locator.find4"],
        languages: "rights.locator.languages",
        privacy: "rights.locator.privacy",
        values: { phone: "1-888-351-4024" },
      },
      {
        id: "acis",
        org: ["Justice Department"],
        kind: "rights.kind.usGovernment",
        href: "https://acis.eoir.justice.gov/en/",
        title: "rights.acis.title",
        summary: "rights.acis.summary",
        finds: ["rights.acis.find1", "rights.acis.find2", "rights.acis.find3", "rights.acis.find4"],
        languages: "rights.acis.languages",
        privacy: "rights.acis.privacy",
        values: { phone: "1-800-898-7180" },
      },
    ],
  },
  {
    id: "legal",
    title: "rights.legal.title",
    summary: "rights.legal.summary",
    resources: [
      {
        id: "notario",
        org: ["Justice Department"],
        kind: "rights.kind.usGovernment",
        href: "https://www.justice.gov/eoir/notario-national-notice",
        title: "rights.notario.title",
        summary: "rights.notario.summary",
        finds: ["rights.notario.find1", "rights.notario.find2", "rights.notario.find3", "rights.notario.find4"],
        languages: "rights.notario.languages",
        privacy: "rights.notario.privacy",
      },
      {
        id: "roster",
        org: ["Justice Department"],
        kind: "rights.kind.usGovernment",
        href: "https://www.justice.gov/eoir/recognition-accreditation-roster-reports",
        title: "rights.roster.title",
        summary: "rights.roster.summary",
        finds: ["rights.roster.find1", "rights.roster.find2", "rights.roster.find3", "rights.roster.find4"],
        languages: "rights.roster.languages",
        privacy: "rights.roster.privacy",
      },
    ],
  },
  {
    id: "report",
    title: "rights.report.title",
    summary: "rights.report.summary",
    intro: "rights.report.intro",
    resources: [
      {
        id: "crcl",
        org: ["DHS Office for Civil Rights and Civil Liberties"],
        kind: "rights.kind.usGovernment",
        href: "https://www.dhs.gov/file-civil-rights-complaint",
        caution: true,
        title: "rights.crcl.title",
        summary: "rights.crcl.summary",
        finds: ["rights.crcl.find1", "rights.crcl.find2", "rights.crcl.find3", "rights.crcl.find4"],
        languages: "rights.crcl.languages",
        privacy: "rights.crcl.privacy",
      },
      {
        id: "oig",
        org: ["DHS Office of Inspector General"],
        kind: "rights.kind.usGovernment",
        href: "https://www.oig.dhs.gov/hotline",
        caution: true,
        title: "rights.oig.title",
        summary: "rights.oig.summary",
        finds: ["rights.oig.find1", "rights.oig.find2", "rights.oig.find3"],
        languages: "rights.oig.languages",
        privacy: "rights.oig.privacy",
        values: { phone: "1-800-323-8603",tty: "1-844-889-4357" },
      },
      {
        id: "opr",
        org: ["ICE Office of Professional Responsibility"],
        kind: "rights.kind.usGovernment",
        href: "https://www.ice.gov/about-ice/opr",
        caution: true,
        title: "rights.opr.title",
        summary: "rights.opr.summary",
        finds: ["rights.opr.find1", "rights.opr.find2", "rights.opr.find3", "rights.opr.find4"],
        languages: "rights.opr.languages",
        privacy: "rights.opr.privacy",
        values: { vanity: "833-4ICE-OPR",phone: "833-442-3677" },
      },
    ],
  },
  {
    id: "situations",
    title: "rights.situations.title",
    summary: "rights.situations.summary",
    resources: [
      {
        id: "phila",
        org: ["Office of Immigrant Affairs","City of Philadelphia"],
        href: "https://www.phila.gov/departments/office-of-immigrant-affairs/resources/",
        title: "rights.phila.title",
        summary: "rights.phila.summary",
        finds: ["rights.phila.find1", "rights.phila.find2", "rights.phila.find3", "rights.phila.find4", "rights.phila.find5"],
        languages: "rights.phila.languages",
        privacy: "rights.phila.privacy",
      },
      {
        id: "narf",
        org: ["Native American Rights Fund"],
        kind: "rights.kind.nonprofit",
        href: "https://narf.org/ice-resources-2026/",
        title: "rights.narf.title",
        summary: "rights.narf.summary",
        finds: ["rights.narf.find1", "rights.narf.find2", "rights.narf.find3", "rights.narf.find4"],
        languages: "rights.narf.languages",
        privacy: "rights.narf.privacy",
        values: { phone: "(303) 447-8760" },
      },
      {
        id: "ailLawyer",
        org: ["American Immigration Lawyers Association"],
        href: "https://www.ailalawyer.com/",
        title: "rights.ailLawyer.title",
        summary: "rights.ailLawyer.summary",
        finds: ["rights.ailLawyer.find1", "rights.ailLawyer.find2", "rights.ailLawyer.find3", "rights.ailLawyer.find4"],
        languages: "rights.ailLawyer.languages",
        privacy: "rights.ailLawyer.privacy",
      },
      {
        id: "immdef",
        org: ["Immigrant Defenders Law Center"],
        kind: "rights.kind.nonprofitCalifornia",
        href: "https://www.immdef.org/immigration-emergency",
        title: "rights.immdef.title",
        summary: "rights.immdef.summary",
        finds: ["rights.immdef.find1", "rights.immdef.find2", "rights.immdef.find3", "rights.immdef.find4"],
        languages: "rights.immdef.languages",
        privacy: "rights.immdef.privacy",
        values: { phone: "(213) 833-8283" },
      },
    ],
  },
];


// Laid out like Settings: on tablets and desktop, the groups are tabs in a
// sidebar beside the open group; on phones, a list of the groups, each
// opening as a page with a way back. The privacy warning heads every group,
// so it is always on screen above the links it is about.
export function RightsResources() {
  const { t } = useT();
  const compact = useLayout() === "phone";
  const [chosen, setChosen] = useState<GroupId | null>(null);
  const shown = chosen ?? (compact ? null : "everyone");
  const group = GROUPS.find((g) => g.id === shown) ?? null;
  // Phones: where focus goes once a group (or the list) shows.
  const focusNext = useRef<string | null>(null);
  function choose(next: GroupId | null) {
    if (compact) focusNext.current = next ? "#rights-pane-title" : `[data-group-row="${shown}"]`;
    setChosen(next);
  }
  // Phones: Back from a topic returns to the list, like "All topics".
  useBackStep("rights", compact && chosen !== null, () => choose(null));
  useEffect(() => {
    document.querySelector(".rights .split-pane")?.scrollTo(0, 0);
    document.querySelector(".modal-layer[data-kind='rights'] .modal")?.scrollTo(0, 0);
    const target = focusNext.current ? document.querySelector<HTMLElement>(focusNext.current) : null;
    focusNext.current = null;
    target?.focus({ preventScroll: true });
  }, [shown]);

  const items: SplitItem<GroupId>[] = GROUPS.map((g) => ({
    id: g.id,
    label: t(g.title),
    icon: GROUP_ICONS[g.id],
    summary: t(g.summary, NAMES),
  }));

  const lead = (
    <p className="rights-lead">{t("rights.lead")}</p>
  );
  const checked = (
    <p className="rights-checked">{t("rights.checked")}</p>
  );

  if (compact) {
    return (
      <div className="rights split" data-layout="compact">
        {group ? (
          <div className="split-pane" id="rights-pane">
            <BackLink onClick={() => choose(null)}>{t("rights.allTopics")}</BackLink>
            <GroupPane group={group} />
            {checked}
          </div>
        ) : (
          <>
            {lead}
            <SplitList items={items} label={t("rights.topicsLabel")} rowAttr="data-group-row" onChoose={choose} />
            {checked}
          </>
        )}
      </div>
    );
  }

  const current = group ?? GROUPS[0];
  return (
    <div className="rights split" data-layout="wide">
      <div className="split-aside">
        {lead}
        <SplitTabs
          items={items}
          current={current.id}
          label={t("rights.topicsLabel")}
          idFor={(id) => `rights-tab-${id}`}
          paneId="rights-pane"
          onChoose={choose}
        />
      </div>
      <div className="split-pane" id="rights-pane" role="tabpanel" aria-labelledby={`rights-tab-${current.id}`}>
        <GroupPane group={current} />
        {checked}
      </div>
    </div>
  );
}

// The phone number a link calls, from a number as the resources write them:
// 1-888-351-4024, 833-442-3677 or (303) 447-8760. The numbers are kept in
// code (each resource's values), never read out of the translated text, so a
// translation can't change the number or where its link goes.
function telOf(number: string) {
  const digits = number.replace(/\D/g, "");
  return digits.length === 10
    ? `+1${digits}`
    : digits.length === 11 && digits.startsWith("1")
      ? `+${digits}`
      : null;
}

// The <tel> and <tty> tags of a resource's messages: each wraps its number
// in a link to call it. The app turns off the phone's own number detection
// (layout.tsx), so hotlines need real links. The number shows exactly as
// written, and doesn't break across lines.
function PhoneLink({ number, children }: { number: string; children: ReactNode }) {
  const tel = telOf(number);
  return tel ? (
    <a className="tel-link" href={`tel:${tel}`}>
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

function phoneTags(values: Values): Tags {
  return {
    tel: (chunks) => <PhoneLink number={String(values.phone ?? "")}>{chunks}</PhoneLink>,
    tty: (chunks) => <PhoneLink number={String(values.tty ?? "")}>{chunks}</PhoneLink>,
  };
}

// One group: its name and what it's for, the privacy warning, then its
// resources, one card each.
function GroupPane({ group }: { group: Group }) {
  const { t, tr } = useT();
  return (
    <>
      <header className="page-head">
        <h3 id="rights-pane-title" tabIndex={-1}>
          {t(group.title)}
        </h3>
        {group.intro ? <p>{t(group.intro)}</p> : null}
      </header>
      <aside className="rights-warning" aria-labelledby="rights-warning-title">
        <span className="icon-chip">
          <ShieldIcon />
        </span>
        <div>
          <h4 id="rights-warning-title">{t("rights.warningTitle")}</h4>
          <p>{t("rights.warningBody")}</p>
        </div>
      </aside>
      <ul className="resource-list" aria-labelledby="rights-pane-title">
        {group.resources.map((resource) => {
          const values = { ...NAMES, ...resource.values };
          const tags = phoneTags(values);
          const title = t(resource.title);
          return (
            <li key={resource.href} className="resource">
              <a className="resource-link" href={resource.href} target="_blank" rel="noreferrer">
                <span>{title}</span>
                <span className="visually-hidden"> {t("rights.opensNewTab")}</span>
                <ArrowIcon />
              </a>
              <p className="resource-by">{formatList(resource.org, "unit")}</p>
              {resource.kind ? <p className="resource-by">{t(resource.kind)}</p> : null}
              <p className="resource-summary">{tr(resource.summary, values, tags)}</p>
              <p className={resource.caution ? "resource-privacy resource-caution" : "resource-privacy"}>
                <ShieldIcon />
                <span>
                  <strong>{t("rights.privacyLead")} </strong>
                  {tr(resource.privacy, values, tags)}
                </span>
              </p>
              <details className="resource-more">
                <summary>
                  <span>
                    {tr("rights.moreSummary", { title }, { sr: (chunks) => <span className="visually-hidden">{chunks}</span> })}
                  </span>
                  <ChevronIcon direction="down" />
                </summary>
                <ul>
                  {resource.finds.map((line) => (
                    <li key={line}>{tr(line, values, tags)}</li>
                  ))}
                </ul>
                <p>
                  <strong>{t("rights.languagesLead")} </strong>
                  {tr(resource.languages, values, tags)}
                </p>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
