import { SEED_NOTES } from "@/lib/seeds";
import Workbench from "@/components/Workbench";

export default function Home() {
  return (
    <>
      <header className="border-b border-[var(--rule)]">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 py-3">
          <div>
            <p className="font-sans text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--ink)]">
              Assessment draft copilot
            </p>
            <p className="mt-1 font-sans text-[12px] text-[var(--muted)]">
              Prototype · not an interRAI product · no real patient data
            </p>
          </div>
          <p className="shrink-0 rounded-[3px] border border-[var(--rule)] px-2.5 py-1.5 font-mono text-[11px] leading-none text-[var(--muted)]">
            synthetic data
          </p>
        </div>
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-3">
          <p className="max-w-[62ch] font-sans text-[13px] leading-snug text-[var(--muted)]">
            Drafts eight assessment fields from a shift note and underlines the
            exact words each value came from. Every value it cannot point at in
            the note is left empty and every candidate it threw away is listed
            at the bottom of the page.
          </p>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <Workbench notes={SEED_NOTES} />
      </main>
    </>
  );
}
