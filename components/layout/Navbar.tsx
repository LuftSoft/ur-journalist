"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/cn";

// `labelKey` looks up the text in the "nav" namespace rather than storing it
// here, so the copy lives in messages/en.json like everything else.
const NAV_LINKS = [
  { href: "/", labelKey: "home" },
  { href: "/app", labelKey: "write" },
  { href: "/docs/api", labelKey: "docs" },
] as const;

const LINK =
  "relative rounded py-1 text-sm font-medium transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent " +
  "focus-visible:ring-offset-4 focus-visible:ring-offset-ink-950";

const CTA =
  "inline-flex h-9 items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium " +
  "text-on-accent transition-colors hover:bg-accent-soft focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-ink-950";

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      {/* y1/y2 must be present as attributes, not only in `animate`: motion
          reads the current value off the DOM to animate from, and an absent
          attribute reads as "undefined", which it can't interpolate — it
          logged a warning per line on every page load. */}
      <motion.line
        x1="4"
        x2="20"
        y1="7"
        y2="7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        style={{ originX: 0.5, originY: 0.5 }}
        animate={open ? { y1: 12, y2: 12, rotate: 45 } : { y1: 7, y2: 7, rotate: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.line
        x1="4"
        x2="20"
        y1="12"
        y2="12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        animate={{ opacity: open ? 0 : 1 }}
        transition={{ duration: 0.15 }}
      />
      <motion.line
        x1="4"
        x2="20"
        y1="17"
        y2="17"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        style={{ originX: 0.5, originY: 0.5 }}
        animate={open ? { y1: 12, y2: 12, rotate: -45 } : { y1: 17, y2: 17, rotate: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

/**
 * Shared across the whole site — rendered once in the root layout so `/`
 * and `/app` (and anything added later) get it identically, instead of each
 * page hand-rolling its own back-link row the way `/app` used to.
 *
 * Deliberately has no notion of a signed-in session: `app/app/layout.tsx`
 * scopes Supabase to `/app` specifically so the landing page's bundle never
 * pays for it (see that file's own comment). A Navbar living in the root
 * layout that read session state would undo exactly that.
 */
export function Navbar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);

  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (latest) => {
    setScrolled(latest > 8);
  });

  useEffect(() => {
    if (open) firstLinkRef.current?.focus();
  }, [open]);

  // Close on route change away from a hash, and always on unmount-adjacent nav.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-50 border-b transition-colors duration-300",
        scrolled
          ? "border-ink-800 bg-ink-950/80 backdrop-blur-md"
          : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-[86rem] items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="group flex items-center gap-2.5 rounded text-sm font-semibold tracking-tight text-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-ink-950"
        >
          {/* The product's own diagram, at 16px: three planned rows, the top
              one approved. Cheaper and more on-message than a generic glyph. */}
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="0.5" y="2" width="6" height="1.8" rx="0.9" fill="currentColor" />
            <rect x="0.5" y="7.1" width="10" height="1.8" rx="0.9" fill="currentColor" opacity="0.5" />
            <rect x="0.5" y="12.2" width="8" height="1.8" rx="0.9" fill="currentColor" opacity="0.5" />
            <circle
              cx="13.2"
              cy="2.9"
              r="2.1"
              className="fill-accent transition-transform duration-300 group-hover:scale-110"
              style={{ transformOrigin: "13.2px 2.9px" }}
            />
          </svg>
          {t("logo")}
        </Link>

        <nav aria-label={t("primary")} className="hidden items-center gap-6 sm:flex">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  LINK,
                  active ? "text-ink-200" : "text-ink-400 hover:text-ink-200",
                )}
              >
                {t(link.labelKey)}
                {/* One underline element shared across the links via layoutId,
                    so switching routes slides it instead of cross-fading two
                    separate bars. */}
                {active ? (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-x-0 -bottom-0.5 h-px bg-accent"
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/app" className={cn(CTA, "hidden sm:inline-flex")}>
            {t("tryItFree")}
          </Link>

          <button
            ref={triggerRef}
            type="button"
            aria-label={open ? t("closeMenu") : t("openMenu")}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-ink-800 text-ink-300 transition-colors hover:border-ink-600 hover:bg-ink-850 hover:text-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 sm:hidden"
          >
            <MenuIcon open={open} />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            role="dialog"
            aria-label={t("menu")}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-b border-ink-800 bg-ink-950 sm:hidden"
          >
            <nav aria-label={t("primary")} className="flex flex-col gap-1 px-5 py-4">
              {NAV_LINKS.map((link, index) => (
                <Link
                  key={link.href}
                  ref={index === 0 ? firstLinkRef : undefined}
                  href={link.href}
                  onClick={close}
                  aria-current={pathname === link.href ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-3 py-2.5 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    pathname === link.href
                      ? "bg-ink-850 text-ink-200"
                      : "text-ink-300 hover:bg-ink-850 hover:text-ink-200",
                  )}
                >
                  {t(link.labelKey)}
                </Link>
              ))}
              <Link href="/app" onClick={close} className={cn(CTA, "mt-2 h-11")}>
                {t("tryItFree")}
              </Link>
            </nav>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
