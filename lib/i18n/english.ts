// The English texts, which every other language falls back to. The server has
// them from the start. In the browser they come with the map screen's code
// (app/_components/map-code.tsx), because the terms bring their own texts, and
// only where they are needed (react.tsx).
import en from "@/messages/en.json";
import { registerEnglish, type Messages } from "./core";

export const EN: Messages = en;

registerEnglish(EN);
