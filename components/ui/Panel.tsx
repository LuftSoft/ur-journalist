"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * The one card the left rail of the studio is built from.
 *
 * Six panels each hand-rolled `rounded-2xl border border-ink-800 bg-ink-900/60
 * p-5` plus their own `text-xs uppercase tracking-wider text-accent` heading,
 * and they had drifted apart in padding and heading placement. This is that
 * shape, once — see `.surface` in globals.css for the visual half.
 */
export function Panel({
  title,
  action,
  children,
  className,
  ...section
}: React.ComponentPropsWithoutRef<"section"> & {
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={cn("surface p-5", className)} {...section}>
      <div className="mb-4 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-accent">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Same card, but the body is behind a disclosure.
 *
 * This exists because of what the studio's left rail looked like to a visitor
 * who hasn't signed in: brand voice, connected sites, API keys and drafts each
 * rendered a full-height card whose entire content was one line of grey text
 * asking them to sign in. Four dead boxes above the fold, on the page whose
 * whole job is "type a topic and watch it work". Collapsed, they're four
 * one-line rows that say what's behind them and stay out of the way.
 *
 * `summary` is what the collapsed state shows instead of the body — the count,
 * or the reason there's nothing to count.
 */
export function CollapsiblePanel({
  title,
  summary,
  action,
  defaultOpen = false,
  children,
  className,
  ...section
}: React.ComponentPropsWithoutRef<"section"> & {
  title: string;
  summary?: React.ReactNode;
  action?: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  return (
    <section className={cn("surface", className)} {...section}>
      <div className="flex items-center gap-2 px-5 py-3.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className="group flex min-w-0 flex-1 items-center gap-2.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-ink-950"
        >
          <motion.svg
            viewBox="0 0 12 12"
            width="10"
            height="10"
            aria-hidden="true"
            className="shrink-0 text-ink-500 transition-colors group-hover:text-accent"
            animate={{ rotate: open ? 90 : 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <path
              d="M4 2 L8.5 6 L4 10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </motion.svg>
          <span className="text-xs font-medium uppercase tracking-wider text-accent">
            {title}
          </span>
          {summary && !open ? (
            <span className="min-w-0 truncate text-xs text-ink-500">
              {summary}
            </span>
          ) : null}
        </button>
        {open ? action : null}
      </div>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="border-t border-ink-800/70 px-5 pb-5 pt-4">
              {children}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
