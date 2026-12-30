"use client";

import { createContext } from "react";

// Whether this server can store and show photos, as the page said when it was
// opened (lib/photo-server.ts).
export const PhotoServerContext = createContext(false);
