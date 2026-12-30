"use client";

import { useEffect, useId, useRef } from "react";
import { useBackStep } from "@/lib/use-back-layers";
import { useT } from "@/lib/i18n/react";

// Phones: the safety tip, asked at the moment it matters, after "Post
// sighting" is pressed (report-form.tsx). Larger screens have room for it in
// the form. It is the browser's own modal dialog, on screen while mounted. It
// sits in the middle of the screen, away from the button that opened it, so a
// double tap there doesn't also press the one in here.
export function PostCheck({ onBack, onPost }: { onBack: () => void; onPost: () => void }) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Closing it puts focus back on "Post sighting", for either answer.
  const post = useRef(false);
  const close = () => dialog.current?.close();
  useBackStep("report", true, close);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="post-check"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-tip`}
      onClose={() => (post.current ? onPost() : onBack())}
    >
      <h2 id={`${id}-title`}>{t("report.checkTitle")}</h2>
      <p id={`${id}-tip`}>{t("report.safetyTip")}</p>
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={close}>
          {t("report.checkBack")}
        </button>
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            post.current = true;
            close();
          }}
        >
          {t("report.post")}
        </button>
      </div>
    </dialog>
  );
}
