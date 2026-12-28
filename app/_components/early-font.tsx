"use client";

import { preload } from "react-dom";
import outfitLatin from "../fonts/outfit-latin.woff2" with { turbopackModuleType: "asset" };

// Asks for the font ahead of everything else, for whoever reads the terms.
// Part of the browser's code only because Next.js gives a file's public
// address there and not in the server's.
export function EarlyFont({ nonce }: { nonce?: string }) {
  preload(outfitLatin, { as: "font", type: "font/woff2", crossOrigin: "anonymous", nonce });
  return null;
}
