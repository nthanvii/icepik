"use client";

import { useEffect, useRef, useState } from "react";
import { acceptPolicy, useBackgroundMotion } from "@/lib/device-storage";
import { askForSightings } from "@/lib/first-sightings";
import { useT } from "@/lib/i18n/react";
import { BothLogos } from "./brand-logo";
import { LavaLamp, LavaToggle } from "./lava-lamp";
import { loadAhead } from "./map-code";
import { PolicyText } from "./policy";
import { POLICY_VERSION } from "./policy-version";

// Shown first: no sign-in, map tiles or CAPTCHA until the person agrees. Only
// the app's own code loads behind it (loadAhead). Agreeing is remembered in
// this browser only; nothing about it is sent to the server.
//
// The server draws it, so the words are there before the code. updated: the
// person agreed to an earlier version; undefined while nobody has looked (on
// the server), and then both titles are in the page and base.css shows one.
export function ConsentScreen({ updated }: { updated?: boolean }) {
  const { t } = useT();
  const [blocked, setBlocked] = useState(false);
  // "I agree" works once the end of the terms has been on screen. When the
  // whole text fits in its box, that's right away.
  const [readToEnd, setReadToEnd] = useState(false);
  const textBox = useRef<HTMLDivElement>(null);
  const textEnd = useRef<HTMLSpanElement>(null);
  // Reads the choice saved in Settings, if any; writes nothing before the
  // person agrees. Pausing lasts until the page is left.
  const motion = useBackgroundMotion();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const box = textBox.current;
    const end = textEnd.current;
    if (!box || !end) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setReadToEnd(true);
          observer.disconnect();
        }
      },
      { root: box },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  useEffect(loadAhead, []);

  // The map before it may have named the tab after a dialog ("Settings"), and
  // the server's title is in the language it picked.
  const known = updated !== undefined;
  useEffect(() => {
    if (known) document.title = t("page.title");
  }, [known, t]);

  function agree() {
    // Still focusable and announced while it can't be used, so keyboard and
    // screen reader users can find it and hear why.
    if (!readToEnd) return;
    const kept = acceptPolicy(POLICY_VERSION);
    // The map screen comes next: the sightings are on their way before it.
    if (kept) askForSightings();
    setBlocked(!kept);
  }

  return (
    <main className="consent">
      <section className="consent-card" aria-labelledby="consent-title">
        <BothLogos className="consent-logo" />
        <h1 id="consent-title" tabIndex={-1}>
          {updated !== true ? <span className="consent-title-first">{t("consent.titleFirst")}</span> : null}
          {updated !== false ? <span className="consent-title-updated">{t("consent.titleUpdated")}</span> : null}
        </h1>
        <p className="consent-intro">{t("consent.intro")}</p>
        <noscript>
          <p className="form-error">{t("consent.noScript")}</p>
        </noscript>
        {/* A region, so its name is read when it takes focus (it takes
            focus so the keyboard can scroll it). */}
        <div
          ref={textBox}
          className="consent-text"
          role="region"
          tabIndex={0}
          aria-label={t("consent.termsLabel")}
        >
          <PolicyText heading="h2" />
          <span ref={textEnd} className="consent-text-end" aria-hidden="true" />
        </div>
        {blocked ? (
          <p className="form-error" role="alert">
            {t("error.siteDataBlocked")}
          </p>
        ) : null}
        <div className="consent-actions">
          <button
            type="button"
            className="primary-button consent-agree"
            aria-disabled={!readToEnd}
            aria-describedby={readToEnd ? undefined : "consent-why"}
            onClick={agree}
          >
            {t("consent.agree")}
          </button>
          {readToEnd ? null : (
            <p id="consent-why" className="consent-why">
              {t("error.consentScrollFirst")}
            </p>
          )}
        </div>
      </section>
      <LavaLamp paused={!motion || paused} />
      {motion ? <LavaToggle paused={paused} onToggle={() => setPaused(!paused)} /> : null}
    </main>
  );
}
