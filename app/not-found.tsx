import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[62ch] flex-col justify-center px-6">
      <h1 className="font-sans text-[15px] tracking-[0.14em] uppercase">
        Page not found
      </h1>
      <p className="mt-3 font-serif text-[17px] leading-relaxed">
        There is one page here: the note reader. Everything else in this
        prototype happens on it.
      </p>
      <div className="mt-6">
        <Link
          href="/"
          className="inline-block rounded-[3px] border border-[var(--ink)] px-2.5 py-1.5 font-sans text-[12px] leading-none text-[var(--ink)] transition-colors duration-[120ms] hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]"
        >
          Open the note reader
        </Link>
      </div>
    </main>
  );
}
