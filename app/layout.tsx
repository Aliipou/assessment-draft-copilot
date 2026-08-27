import type { Metadata } from "next";
import {
  Bricolage_Grotesque,
  IBM_Plex_Mono,
  Source_Serif_4,
} from "next/font/google";
import "./globals.css";

/** The system's voice: chrome, headings, buttons. */
const ui = Bricolage_Grotesque({
  variable: "--font-ui",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

/** The human's voice: the note body. */
const note = Source_Serif_4({
  variable: "--font-note",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

/** The machine's voice: field keys, enum values, offsets, reject reasons. */
const machine = IBM_Plex_Mono({
  variable: "--font-machine",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Assessment draft copilot",
  description:
    "Drafts assessment fields from a care note and underlines the exact text each value came from. Prototype, not an interRAI product, no real patient data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${ui.variable} ${note.variable} ${machine.variable} h-full`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
