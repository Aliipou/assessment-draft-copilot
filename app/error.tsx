"use client";

import { useEffect } from "react";

/**
 * The last line of defence. Says what happened and what to do next, in the
 * interface's voice, and does not apologise.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Identifier only. Note text never reaches a log line.
    console.error("[render]", error.digest ?? error.name);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[62ch] flex-col justify-center px-6">
      <h1 className="font-sans text-[15px] tracking-[0.14em] uppercase">
        Something failed to render
      </h1>
      <p className="mt-3 font-serif text-[17px] leading-relaxed">
        No draft was lost, because nothing here is saved in the first place.
        Reload the page and select a note again.
      </p>
      {error.digest !== undefined && (
        <p className="mt-3 font-mono text-[11px] text-[var(--muted)]">
          digest {error.digest}
        </p>
      )}
      <div className="mt-6">
        <button
          type="button"
          onClick={reset}
          className="cursor-pointer rounded-[3px] border border-[var(--ink)] px-2.5 py-1.5 font-sans text-[12px] leading-none text-[var(--ink)] transition-colors duration-[120ms] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
