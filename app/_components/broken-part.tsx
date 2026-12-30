"use client";

import { Component, useEffect, useRef, type ReactNode } from "react";
import { useT } from "@/lib/i18n/react";

// A crash while a part of the screen is drawn stays in that part: the rest
// goes on working, and in its place come a sentence and a button that draws it
// anew. Without this, React takes the whole screen away (app/error.tsx).
// Nothing is logged here: an error can hold what a person wrote.
export class KeepApart extends Component<
  { frame?: (message: ReactNode) => ReactNode; onBroken?: () => void; children: ReactNode },
  { broken: boolean }
> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch() {
    this.props.onBroken?.();
  }

  render() {
    const { frame, children } = this.props;
    if (!this.state.broken) return children;
    const message = <Broken onRetry={() => this.setState({ broken: false })} />;
    return frame ? frame(message) : message;
  }
}

export function Broken({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  const button = useRef<HTMLButtonElement>(null);
  // Focus may have been in what is gone now.
  useEffect(() => {
    if (document.activeElement === document.body) button.current?.focus();
  }, []);
  return (
    <div className="list-empty" role="alert">
      <p>{t("error.generic")}</p>
      <button ref={button} type="button" className="link-button" onClick={onRetry}>
        {t("map.list.retry")}
      </button>
    </div>
  );
}
