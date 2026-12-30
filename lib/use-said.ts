import { useCallback, useEffect, useRef, useState } from "react";

// What a status line for screen readers says. They read a line when it
// changes, so the same words again go away for a moment first.
export function useSaid() {
  const [said, setSaid] = useState("");
  const now = useRef("");
  const again = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(again.current), []);
  const say = useCallback((text: string) => {
    window.clearTimeout(again.current);
    if (text && text === now.current) {
      setSaid("");
      again.current = window.setTimeout(() => setSaid(text), 150);
    } else setSaid(text);
    now.current = text;
  }, []);
  return [said, say] as const;
}
