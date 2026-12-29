"use client";

import { Broken } from "./_components/broken-part";

let tried = false;

// Instead of Next.js's own page, when something breaks that no smaller part
// keeps to itself (broken-part.tsx). "Try again" draws the app anew, which
// needs no connection; from the second time on the page is loaded again.
export default function ErrorScreen({ reset }: { reset: () => void }) {
  return (
    <main className="splash map-failed">
      <Broken
        onRetry={() => {
          if (tried) return window.location.reload();
          tried = true;
          reset();
        }}
      />
    </main>
  );
}
