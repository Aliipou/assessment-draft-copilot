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

const SITE = "https://assessment-draft-copilot.vercel.app";

const DESCRIPTION =
  "Drafts assessment fields from a care note and underlines the exact text each value came from. " +
  "Prototype, not an interRAI product, no real patient data.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: {
    default: "Assessment draft copilot",
    template: "%s · Assessment draft copilot",
  },
  description: DESCRIPTION,
  applicationName: "Assessment draft copilot",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE,
    siteName: "Assessment draft copilot",
    title: "Assessment draft copilot",
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "Assessment draft copilot",
    description: DESCRIPTION,
  },
  // A prototype holding invented clinical schema has no business ranking for
  // care-assessment queries. It is public to be read from a link, not found.
  robots: { index: false, follow: false },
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
