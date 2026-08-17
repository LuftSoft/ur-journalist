import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { Navbar } from "@/components/layout/Navbar";
import { ThemeScript } from "@/components/theme/ThemeScript";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The article renders in a real editorial serif — the tool should look like it
// makes documents, not like it makes chat messages.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Outline — the AI blog writer that plans first",
    template: "%s",
  },
  description:
    "Describe a topic, approve the outline, then watch the article get written section by section. Free to try, no signup.",
  openGraph: {
    title: "Outline — the AI blog writer that plans first",
    description:
      "Approve the outline before a single sentence is written. Vietnamese and English. Free to try, no signup.",
    type: "website",
    url: siteUrl(),
  },
  twitter: {
    card: "summary_large_image",
    title: "Outline — the AI blog writer that plans first",
    description:
      "Approve the outline before a single sentence is written. Free to try, no signup.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // ThemeScript sets `data-theme` on this element before hydration, from
      // localStorage/system preference the server can't know — an expected,
      // intentional mismatch, not a bug. Without this, React logs a
      // hydration-mismatch warning on every load (see ThemeScript.tsx).
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeScript />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-accent"
        >
          Skip to content
        </a>
        <Navbar />
        {children}
      </body>
    </html>
  );
}
