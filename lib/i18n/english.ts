// The English texts in the browser, which every other language falls back to.
// They come with the map screen's code (app/_components/map-code.tsx), because
// the terms bring their own texts, and only where they are needed (react.tsx).
// The dialogs' come later (text-parts.cjs). The server has all of them from the
// start (server.ts).
import en from "@/messages/en.json?first";
import { registerEnglish } from "./core";
import type { LoadTexts } from "./languages";

registerEnglish(en);

export const loadEnglish: LoadTexts = (part) =>
  part === "first" ? Promise.resolve(en) : import("@/messages/en.json?later").then((m) => m.default);
