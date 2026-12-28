import { useEffect, useEffectEvent, useState } from "react";

// A yes or no measured on the screen: in the next frame after "again" has
// changed (what the answer depends on, as text), when the window changes size,
// and when this element does.
export function useMeasured(measure: () => boolean, again: string, element?: string) {
  const [measured, setMeasured] = useState(false);
  const update = useEffectEvent(() => setMeasured(measure()));
  useEffect(() => {
    const onChange = () => update();
    const frame = window.requestAnimationFrame(onChange);
    const observer = new ResizeObserver(onChange);
    const watched = element && document.querySelector(element);
    if (watched) observer.observe(watched);
    window.addEventListener("resize", onChange);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", onChange);
    };
  }, [again, element]);
  return measured;
}
