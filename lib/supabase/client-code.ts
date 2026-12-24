// The Supabase client, about 60 KB compressed. The first pins don't need it
// (lib/first-sightings.ts), so it is a download of its own.
import { useEffect, useMemo } from "react";
import { later, useLater } from "@/lib/later";
import { projectFor } from "./config";

export const clientCode = later(() => import("./client"));

// The client for the real map or the demo. null until its code is here, and
// for good where that project isn't set up. If the code can't be downloaded,
// it is asked for again after 2 seconds, then 4, and so on up to a minute, and
// as soon as the connection is back.
export function useClient(demo: boolean) {
  const { configured } = projectFor(demo);
  const code = useLater(clientCode);
  useEffect(() => {
    if (!configured || code) return;
    let wait = 2000;
    let timer: number | undefined;
    let turn = 0;
    const ask = () => {
      window.clearTimeout(timer);
      const mine = ++turn;
      clientCode.load().catch(() => {
        if (mine !== turn) return;
        timer = window.setTimeout(ask, wait);
        wait = Math.min(wait * 2, 60_000);
      });
    };
    const onOnline = () => {
      wait = 2000;
      ask();
    };
    ask();
    window.addEventListener("online", onOnline);
    return () => {
      turn++;
      window.clearTimeout(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [configured, code]);
  return useMemo(() => (configured && code ? code.createClient(demo) : null), [configured, code, demo]);
}
