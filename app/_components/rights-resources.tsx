"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLayout } from "@/lib/layout";
import { useBackStep } from "@/lib/use-back-layers";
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
  // What it's for, as the card's title and the link's name.
  title: string;
  // Who runs it.
  by: string;
  href: string;
  // Run by DHS or ICE: its privacy line stands out (and says why).
  caution?: boolean;
  summary: string;
  finds: string[];
  languages: string;
  // What happens to your information there. Always shown.
  privacy: string;
};

type GroupId = "everyone" | "legal" | "report" | "situations";

type Group = {
  id: GroupId;
  title: string;
  intro?: string;
  // Phones: the line under the group's name in the list. Names what's in it.
  summary: string;
  resources: Resource[];
};

const GROUP_ICONS: Record<GroupId, ReactNode> = {
  everyone: <BookIcon />,
  legal: <ScalesIcon />,
  report: <FlagIcon />,
  situations: <SignpostIcon />,
};

const GROUPS: Group[] = [
  {
    id: "everyone",
    title: "For everyone",
    summary: "Your rights, Red Cards, legal help and court cases",
    intro: "Read these before you ever need them, and share them with your family.",
    resources: [
      {
        title: "Know Your Rights guides",
        by: "National Immigrant Justice Center · Nonprofit, Chicago",
        href: "https://immigrantjustice.org/for-immigrants/know-your-rights/",
        summary:
          "Plain-language guides on what to do if ICE stops you, and how to prepare your family.",
        finds: [
          "What to do if ICE comes to your door, stops your car or stops you outside, with examples of an ICE warrant and a warrant signed by a judge",
          "How to make a family safety plan and arrange care for children",
          "How to find someone in ICE detention, and what to do next",
          "Guides on DACA, asylum, TPS and avoiding immigration fraud",
          "Each guide says when it was last updated; some are from 2024. Its free legal help and hotline are for Illinois and Indiana only",
        ],
        languages:
          "The site has a translation menu for Spanish, French and Pashto. The “If You Encounter ICE” guide comes in English, Spanish, Haitian Creole and French.",
        privacy:
          "Its pages use Google and LinkedIn tracking, and any form you fill in, such as its newsletter, goes to the nonprofit.",
      },
      {
        title: "Red Cards to carry with you",
        by: "Immigrant Legal Resource Center · Nonprofit",
        href: "https://www.ilrc.org/redcards",
        summary:
          "Free wallet cards that help you use your constitutional rights if immigration officers come to you.",
        finds: [
          "Card files to print yourself, at business-card size, with printing tips",
          "How nonprofits can order printed cards",
          "A warning that Red Cards are always free: don't pay sellers online for them",
          "Links to the center's other Know Your Rights materials and a family preparedness plan. Many of its other guides are about California or Texas",
          "The center trains lawyers and advocates. It doesn't give individual legal advice",
        ],
        languages:
          "Cards in 59 languages, including Spanish, Chinese, Arabic, Haitian Creole, French, Portuguese, Russian, Vietnamese, Swahili, Mam and Nahuatl. The website itself is in English.",
        privacy:
          "Printing cards asks for nothing, but its pages use Google tracking.",
      },
      {
        title: "Tricks ICE uses to get you to open the door",
        by: "Immigrant Defense Project · Nonprofit, New York",
        href: "https://www.immigrantdefenseproject.org/ice-ruses/",
        summary:
          "How ICE agents get people to open the door or talk to them, such as by pretending to be local police, and what you can do.",
        finds: [
          "Common tricks in person and by phone: posing as police, a delivery worker or a court confirming your details",
          "Why it matters: ICE generally needs a warrant signed by a judge, or your consent, to enter a home",
          "What you can do: ask for ID, ask them to slide a warrant under the door, keep the door closed and stay silent",
          "Flyers to download and share",
          "Many of its examples are from New York",
        ],
        languages: "English and Spanish.",
        privacy:
          "Anything you send it, such as a request for legal advice, goes to the nonprofit.",
      },
      {
        title: "Find free or low-cost legal help",
        by: "Immigration Advocates Network · Nonprofit directory",
        href: "https://www.immigrationadvocates.org/legaldirectory/",
        summary:
          "A national directory of over 900 nonprofit immigration legal services. The best first place to look for affordable help.",
        finds: [
          "Search by state, county, ZIP code or detention facility",
          "Filter by the kind of help you need and the languages the staff speak",
          "Each provider's contact details and services",
          "Some providers may charge a small fee",
        ],
        languages:
          "English, Spanish, Arabic, Chinese, Farsi, French, Haitian Creole, Hmong, Khmer, Korean, Russian and Vietnamese.",
        privacy:
          "Searching asks for no name or ID. What you tell a provider goes to that provider.",
      },
      {
        title: "Find someone detained by ICE",
        by: "ICE · U.S. government",
        href: "https://locator.ice.gov/odls/",
        caution: true,
        summary: "ICE's own tool to find out whether an adult is held by ICE, and where.",
        finds: [
          "Search by A-number and country of birth, or by exact name and country of birth",
          "The detention center, and how to contact it",
          "It doesn't cover people under 18, and it can be up to 8 hours behind",
          "ICE's detainee information line: 1-888-351-4024, Monday to Friday, 8 a.m. to 8 p.m. Eastern time",
        ],
        languages:
          "English, Spanish, Arabic, Chinese, French, Haitian Creole, Portuguese, Russian, Somali, Turkish and Vietnamese.",
        privacy:
          "This is ICE's own website. What you type, such as a person's name, country of birth and A-number, goes to ICE. ICE says it logs your IP address and the pages you visit, but not what you search, and doesn't use them for enforcement. ICEPik can't check that.",
      },
      {
        title: "Immigration court case status",
        by: "Justice Department · U.S. government",
        href: "https://acis.eoir.justice.gov/en/",
        summary:
          "The immigration courts' official case information. Also by phone at 1-800-898-7180, 24 hours a day.",
        finds: [
          "The next hearing's date, time and place",
          "The judge's decision, and appeal deadlines",
          "The court's address and phone number",
          "You need the person's A-number. Court notices, not this tool, are the official record",
        ],
        languages: "The website and the phone line are in English and Spanish.",
        privacy:
          "Not ICE. The A-number and nationality you enter go to the Justice Department.",
      },
    ],
  },
  {
    id: "legal",
    title: "If you need them",
    summary: "Notario fraud, and checking a legal representative",
    resources: [
      {
        title: "Avoid notario fraud",
        by: "Justice Department · U.S. government",
        href: "https://www.justice.gov/eoir/notario-national-notice",
        summary:
          "Only licensed lawyers and accredited representatives may give you immigration legal advice. Notarios and “immigration consultants” may not. Read this before you pay anyone.",
        finds: [
          "Warning signs, such as being asked to sign blank papers or to pay without a receipt",
          "Keep copies of everything that's filed for you",
          "How to report a notario: to your state bar or your state's Attorney General",
          "How to check that someone may represent you",
        ],
        languages: "English and Spanish.",
        privacy: "Information only: it asks for nothing.",
      },
      {
        title: "Check a legal representative",
        by: "Justice Department · U.S. government",
        href: "https://www.justice.gov/eoir/recognition-accreditation-roster-reports",
        summary:
          "Official lists of nonprofits allowed to represent immigrants, and of their accredited representatives: trained non-lawyers who may give legal help through those nonprofits.",
        finds: [
          "The list of recognized organizations",
          "The list of accredited representatives",
          "Both lists by state and city",
          "Updated often. An asterisk marks a renewal that's still pending",
        ],
        languages: "English.",
        privacy: "PDF lists that ask for nothing.",
      },
    ],
  },
  {
    id: "report",
    title: "Report abuse or misconduct",
    summary: "Complaints about DHS and ICE staff",
    intro:
      "Use these after something has gone wrong. If you can, talk to a lawyer first: a complaint can affect your case.",
    resources: [
      {
        title: "File a civil rights complaint",
        by: "DHS Office for Civil Rights and Civil Liberties · U.S. government",
        href: "https://www.dhs.gov/file-civil-rights-complaint",
        caution: true,
        summary:
          "If ICE, CBP or other DHS staff violated your civil rights, for example through discrimination, abuse or problems in detention.",
        finds: [
          "An online complaint form that gives you a confirmation number",
          "What kinds of problems it covers",
          "Other DHS offices that take complaints",
          "It can't give you legal remedies, and it suggests seeing a lawyer",
        ],
        languages: "The page is in English. DHS's earlier complaint form says complaints are accepted in any language, with interpreters.",
        privacy:
          "This office is part of DHS, the department that runs ICE. A complaint asks for your name, address, birth date and A-number. You can leave out your name, or ask that it not be passed on, but either may stop an investigation. What you send may be shared within DHS.",
      },
      {
        title: "Report fraud or abuse by DHS staff",
        by: "DHS Office of Inspector General · U.S. government",
        href: "https://www.oig.dhs.gov/hotline",
        caution: true,
        summary:
          "Report fraud, abuse or crimes by DHS employees or contractors, including ICE's.",
        finds: [
          "An online form, the phone line 1-800-323-8603 (TTY 1-844-889-4357), or mail",
          "Reports of retaliation against whistleblowers",
          "It isn't for emergencies: call 911",
        ],
        languages: "English. Interpreters are free on request, and there's information in Spanish.",
        privacy:
          "The Inspector General is part of DHS. You can report anonymously or confidentially, but the online form needs an email address for a complaint number, and its site says reports of immigration violations are passed to ICE.",
      },
      {
        title: "Report misconduct by ICE staff",
        by: "ICE Office of Professional Responsibility · U.S. government",
        href: "https://www.ice.gov/about-ice/opr",
        caution: true,
        summary:
          "ICE's internal affairs office investigates misconduct by ICE employees and contractors, and inspects detention centers.",
        finds: [
          "Phone: 833-4ICE-OPR (833-442-3677)",
          "An email address and a web form",
          "A link to the DHS Inspector General",
          "It can't change ICE's decisions in a case",
        ],
        languages: "English.",
        privacy:
          "This goes straight to ICE. Its form asks for your name, address and A-number, and a signed statement under penalty of perjury, even for an anonymous report. What you send may be shared within DHS.",
      },
    ],
  },
  {
    id: "situations",
    title: "For specific situations",
    summary: "Philadelphia, Native Americans, lawyers, churches and workplaces",
    resources: [
      {
        title: "Philadelphia resources for immigrants",
        by: "Office of Immigrant Affairs · City of Philadelphia",
        href: "https://www.phila.gov/departments/office-of-immigrant-affairs/resources/",
        summary:
          "Guides, forms and tools for immigrants who live or work in Philadelphia, and for their employers.",
        finds: [
          "Workers' rights: wage theft, paid sick leave, discrimination, retaliation and safety",
          "A searchable immigrant resource finder, and citizenship resources",
          "Language access cards to ask city offices for an interpreter, and a form to report problems getting one",
          "Guides for employers, such as on I-9 audits",
          "Some items are old, such as a 2020 voter guide. The page doesn't cover immigration legal help",
        ],
        languages:
          "English, Spanish, Chinese, Arabic, Haitian Creole, French, Swahili, Portuguese, Russian and Vietnamese.",
        privacy:
          "Not ICE. The page asks for nothing, but it uses Google Analytics, and any form you send goes to the city.",
      },
      {
        title: "If you're Native American",
        by: "Native American Rights Fund · Nonprofit",
        href: "https://narf.org/ice-resources-2026/",
        summary:
          "Guidance for Tribal citizens questioned or detained by ICE, and for Native-serving nonprofits.",
        finds: [
          "Your rights at home, in a car, at work, in public and in detention",
          "Carry Tribal or state ID, and ask for an interpreter",
          "A printable flyer, a fact sheet for nonprofits and a webinar recording",
          "How to report a rights violation to the fund: (303) 447-8760",
        ],
        languages: "English.",
        privacy: "The page has no forms. What you send the fund goes to the fund.",
      },
      {
        title: "Find a private immigration lawyer",
        by: "American Immigration Lawyers Association",
        href: "https://www.ailalawyer.com/",
        summary:
          "Search the association's member lawyers. Private lawyers usually charge fees.",
        finds: [
          "Search by city, state or ZIP code and by type of case",
          "Filter by the languages a lawyer speaks",
          "Help choosing the right kind of lawyer, and answers on costs and notario fraud",
          "It isn't a referral service, and it gives no legal advice",
        ],
        languages: "English and Spanish. You can look for a lawyer who speaks any of over 150 languages.",
        privacy:
          "Searching asks for no name. It says it won't save or sell your IP address, but it uses Google tracking.",
      },
      {
        title: "If ICE comes to a church, hospital or workplace",
        by: "Immigrant Defenders Law Center · Nonprofit, California",
        href: "https://www.immdef.org/immigration-emergency",
        summary:
          "One-page guides for when ICE comes to a place of worship, a hospital, or your home or work.",
        finds: [
          "Know your rights at church, at the hospital, and at home or work",
          "At airports, during HSI “wellness checks”, and how to read immigration warrants",
          "A family preparedness packet",
          "A legal resources hotline for Southern California, (213) 833-8283, on weekdays from 9 to 4. It isn't for reporting ICE activity",
        ],
        languages: "English and Spanish.",
        privacy:
          "The guides ask for nothing. The site has a newsletter sign-up and donations.",
      },
    ],
  },
];

// Laid out like Settings: on tablets and desktop, the groups are tabs in a
// sidebar beside the open group; on phones, a list of the groups, each
// opening as a page with a way back. The privacy warning heads every group,
// so it is always on screen above the links it is about.
export function RightsResources() {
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
    label: g.title,
    icon: GROUP_ICONS[g.id],
    summary: g.summary,
  }));

  const lead = (
    <p className="rights-lead">
      Trusted resources to keep close at hand. You have rights regardless of your immigration status.
      This is general information, not legal advice.
    </p>
  );
  const checked = (
    <p className="rights-checked">
      Checked against each site on 14 December 2026. Sites change, so look for the date on any guide
      you use.
    </p>
  );

  if (compact) {
    return (
      <div className="rights split" data-layout="compact">
        {group ? (
          <div className="split-pane" id="rights-pane">
            <BackLink onClick={() => choose(null)}>All topics</BackLink>
            <GroupPane group={group} />
            {checked}
          </div>
        ) : (
          <>
            {lead}
            <SplitList items={items} label="Know Your Rights topics" rowAttr="data-group-row" onChoose={choose} />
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
          label="Know Your Rights topics"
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

// US phone numbers as the resources write them: 1-888-351-4024,
// 833-442-3677 or (303) 447-8760. A vanity number such as 833-4ICE-OPR has
// letters, so it doesn't match and stays text beside its digits.
const PHONE = /(\(\d{3}\) \d{3}-\d{4}|\b(?:1-)?\d{3}-\d{3}-\d{4}\b)/;

// Text with each phone number as a link to call it. The app turns off the
// phone's own number detection (layout.tsx), so hotlines need real links.
// The number shows exactly as written, and doesn't break across lines.
function WithPhones({ text }: { text: string }) {
  const parts = text.split(PHONE);
  if (parts.length === 1) return text;
  return parts.map((part, i) => {
    // split() puts each number at an odd index.
    if (i % 2 === 0) return part;
    const digits = part.replace(/\D/g, "");
    const tel =
      digits.length === 10
        ? `+1${digits}`
        : digits.length === 11 && digits.startsWith("1")
          ? `+${digits}`
          : null;
    return tel ? (
      <a key={i} className="tel-link" href={`tel:${tel}`}>
        {part}
      </a>
    ) : (
      part
    );
  });
}

// One group: its name and what it's for, the privacy warning, then its
// resources, one card each.
function GroupPane({ group }: { group: Group }) {
  return (
    <>
      <header className="page-head">
        <h3 id="rights-pane-title" tabIndex={-1}>
          {group.title}
        </h3>
        {group.intro ? <p>{group.intro}</p> : null}
      </header>
      <aside className="rights-warning" aria-labelledby="rights-warning-title">
        <span className="icon-chip">
          <ShieldIcon />
        </span>
        <div>
          <h4 id="rights-warning-title">Your information isn&apos;t protected there</h4>
          <p>
            These links leave ICEPik, and its privacy protections don&apos;t go with you. Each site sees
            your visit, and what you type or search goes to whoever runs it: for some, the U.S.
            government or ICE itself. ICEPik doesn&apos;t tell them you came from ICEPik.
          </p>
        </div>
      </aside>
      <ul className="resource-list" aria-labelledby="rights-pane-title">
        {group.resources.map((resource) => (
          <li key={resource.href} className="resource">
            <a className="resource-link" href={resource.href} target="_blank" rel="noreferrer">
              <span>{resource.title}</span>
              <span className="visually-hidden"> (opens in a new tab)</span>
              <ArrowIcon />
            </a>
            <p className="resource-by">{resource.by}</p>
            <p className="resource-summary">
              <WithPhones text={resource.summary} />
            </p>
            <p className={resource.caution ? "resource-privacy resource-caution" : "resource-privacy"}>
              <ShieldIcon />
              <span>
                <strong>Your information: </strong>
                <WithPhones text={resource.privacy} />
              </span>
            </p>
            <details className="resource-more">
              <summary>
                <span>
                  What you&apos;ll find and languages
                  <span className="visually-hidden">: {resource.title}</span>
                </span>
                <ChevronIcon direction="down" />
              </summary>
              <ul>
                {resource.finds.map((line) => (
                  <li key={line}>
                    <WithPhones text={line} />
                  </li>
                ))}
              </ul>
              <p>
                <strong>Languages: </strong>
                <WithPhones text={resource.languages} />
              </p>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
