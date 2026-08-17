"use client";

// Imported from "motion/react" (not the root "motion" package) so this
// shares one bundle with Navbar.tsx and Reveal.tsx instead of pulling in a
// second, separately-chunked copy of the animation engine.
import { animate } from "motion/react";
import { useRef } from "react";

function currentTheme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/**
 * No React state for the theme itself — on purpose. This button reads and
 * writes `<html data-theme>` straight from the DOM, the same attribute
 * ThemeScript.tsx sets before hydration. Keeping "what theme is active" out
 * of React state sidesteps the classic theme-toggle hydration mismatch:
 * the server has no idea which theme a visitor's `localStorage` holds, so
 * any component whose *rendered output* depends on that value would have to
 * guess on the server and risk warning (or flashing) when the client
 * disagrees. Both icons render unconditionally instead, and globals.css
 * shows/hides them with a `[data-theme]` attribute selector — CSS the
 * blocking script has already resolved before the first paint, so there's
 * nothing left to mismatch.
 */
export function ThemeToggle() {
  const buttonRef = useRef<HTMLButtonElement>(null);

  function handleClick() {
    const root = document.documentElement;
    const next = currentTheme() === "dark" ? "light" : "dark";
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function apply() {
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem("theme", next);
      } catch {
        // Private browsing / storage disabled — theme just won't persist.
      }
    }

    if (buttonRef.current && !reduceMotion) {
      // Imperative, not declarative state — this is a one-off flourish on a
      // DOM mutation React doesn't own, exactly the case motion's standalone
      // animate() is for rather than a component driven by React state.
      animate(
        buttonRef.current,
        { rotate: next === "dark" ? -180 : 180, scale: [1, 0.82, 1] },
        { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
      );
    }

    const canViewTransition =
      typeof document.startViewTransition === "function" && !reduceMotion;

    if (canViewTransition) {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) {
        root.style.setProperty("--theme-toggle-x", `${rect.left + rect.width / 2}px`);
        root.style.setProperty("--theme-toggle-y", `${rect.top + rect.height / 2}px`);
      }
      // A rapid second click while a transition is still running makes the
      // browser reject the first one's promises (InvalidStateError) — that's
      // documented, expected behavior, not a bug here, but left uncaught it
      // surfaces as an unhandled rejection. The DOM update itself (apply())
      // still runs either way.
      const transition = document.startViewTransition(apply);
      transition.ready.catch(() => {});
      transition.finished.catch(() => {});
    } else {
      apply();
    }
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleClick}
      aria-label="Switch between light and dark theme"
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-ink-800 text-ink-300 transition-colors hover:border-ink-600 hover:bg-ink-850 hover:text-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="theme-icon-sun size-4"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="theme-icon-moon size-4"
      >
        <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
      </svg>
    </button>
  );
}
