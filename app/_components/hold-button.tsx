"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatNumber } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/react";

// A red button that must be held down for some seconds before anything
// happens, so an account or this device's data isn't deleted by a stray tap.
// Letting go early starts over. Holding it to the end only opens the next
// step (the password, or a question): it never deletes by itself.
//
// Not everyone can hold a button that long. A key press (Enter or Space) and
// a screen reader's own press start the same count without holding (WCAG
// 2.1.1 asks for no timing on a key), and a second press stops it. After
// letting go early, "I can't hold the button" does the same for a finger or
// a mouse.

type Run = { by: "hold" | "count"; left: number };

export function HoldButton({
  seconds,
  label,
  onHeld,
  onCancel,
  cancelLabel,
}: {
  seconds: number;
  label: string;
  onHeld: () => void;
  onCancel: () => void;
  cancelLabel: string;
}) {
  const { t, tp } = useT();
  const [run, setRun] = useState<Run | null>(null);
  const [early, setEarly] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);
  const hintId = useId();

  const stop = () => {
    window.clearInterval(timer.current);
    timer.current = undefined;
    setRun(null);
  };

  function start(by: Run["by"]) {
    const end = performance.now() + seconds * 1000;
    window.clearInterval(timer.current);
    setEarly(false);
    setRun({ by, left: seconds });
    timer.current = window.setInterval(() => {
      const left = Math.ceil((end - performance.now()) / 1000);
      if (left > 0) return setRun((now) => (now && now.left !== left ? { ...now, left } : now));
      stop();
      onHeld();
    }, 100);
  }

  // Leaving the screen, or the app, ends the count.
  useEffect(() => {
    const leave = () => {
      if (!document.hidden) return;
      window.clearInterval(timer.current);
      setRun(null);
    };
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.clearInterval(timer.current);
    };
  }, []);

  const toggleCount = () => (run ? stop() : start("count"));

  function letGo() {
    if (run?.by !== "hold") return;
    stop();
    setEarly(true);
  }

  return (
    <>
      <p id={hintId} className="hold-hint" role="status">
        {run?.by === "count"
          ? t("settings.holdCounting")
          : early
            ? tp("settings.holdEarly", seconds)
            : tp("settings.holdHint", seconds)}
      </p>
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          ref={button}
          type="button"
          className="danger-button hold-button"
          data-running={run?.by}
          style={{ "--hold": `${seconds}s` } as React.CSSProperties}
          aria-describedby={hintId}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary || run) return;
            // A finger that drifts off the button is still holding it.
            event.currentTarget.setPointerCapture(event.pointerId);
            start("hold");
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            if (!event.repeat) toggleCount();
          }}
          onKeyUp={(event) => {
            // Some browsers click a button when Space is let go.
            if (event.key === " ") event.preventDefault();
          }}
          onClick={(event) => {
            // detail 0: a screen reader's press, which has no pointer. Any
            // press stops a count that runs by itself.
            if (event.detail === 0) toggleCount();
            else if (run?.by === "count") stop();
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <span className="hold-fill" aria-hidden="true" />
          {/* Both words take the same room, so the button keeps its size. */}
          <span className="hold-words">
            <span data-off={run ? "" : undefined}>{label}</span>
            <span data-off={run ? undefined : ""}>
              {t(run?.by === "count" ? "settings.holdStop" : "settings.holdKeep", {
                seconds: formatNumber(run?.left ?? seconds),
              })}
            </span>
          </span>
        </button>
      </div>
      {early ? (
        <button
          type="button"
          className="text-button hold-other"
          onClick={() => {
            start("count");
            button.current?.focus();
          }}
        >
          {t("settings.holdCannot")}
        </button>
      ) : null}
    </>
  );
}
