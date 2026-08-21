import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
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

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  const title = t("titleDefault");
  return {
    metadataBase: new URL(siteUrl()),
    title: {
      default: title,
      template: "%s",
    },
    description: t("description"),
    openGraph: {
      title,
      description: t("ogDescription"),
      type: "website",
      url: siteUrl(),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: t("twitterDescription"),
    },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const messages = await getMessages();
  const t = await getTranslations("meta");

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
        <NextIntlClientProvider messages={messages}>
          <ThemeScript />
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-accent"
          >
            {t("skipToContent")}
          </a>
          <Navbar />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
