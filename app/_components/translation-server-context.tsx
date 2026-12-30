"use client";

import { createContext } from "react";

// Whether this server can translate, as the page said when it was opened
// (lib/translate.ts).
export const TranslationServerContext = createContext(false);
