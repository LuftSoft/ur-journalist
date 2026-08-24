"use client";

import { useEffect, useRef } from "react";

// Percentages, matching the CSS fallback in globals.css (`body::before`) so
// the very first frame — before any pointer move has fired — lines up with
// what every other route already shows statically.
const DEFAULT_POS = { x: 18, y: -8 };

// Lower = more trailing lag ("ink still settling" rather than snapping to
// the pointer). Tuned by feel against the ink-reveal/mark-in timings already
// in this file, not derived from anything.
const EASE = 0.08;
const SETTLE_EPSILON = 0.05;

/**
 * Makes the landing page's top-left background glow (an existing static
 * `body::before` radial-gradient — see globals.css) trail the mouse cursor.
 *
 * Renders nothing itself: it only drives the `--cursor-glow-x`/`-y` custom
 * properties on the root element via refs, never React state, since pointer
 * moves fire far more often than any component should re-render. Landing-
 * only by construction — it's mounted solely from app/page.tsx — and always
 * cleans its own properties up on unmount, so navigating away restores the
 * static position for every other route instantly rather than leaving it
 * parked wherever the cursor last was.
 *
 * Skipped entirely for coarse pointers (nothing to trail on touch) and for
 * reduced-motion users, matching MagneticCta's guard.
 */
export function CursorGlow() {
  const targetRef = useRef({ ...DEFAULT_POS });
  const currentRef = useRef({ ...DEFAULT_POS });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;

    const root = document.documentElement;

    function tick() {
      const target = targetRef.current;
      const current = currentRef.current;
      current.x += (target.x - current.x) * EASE;
      current.y += (target.y - current.y) * EASE;

      root.style.setProperty("--cursor-glow-x", `${current.x.toFixed(2)}%`);
      root.style.setProperty("--cursor-glow-y", `${current.y.toFixed(2)}%`);

      const settled =
        Math.abs(target.x - current.x) < SETTLE_EPSILON &&
        Math.abs(target.y - current.y) < SETTLE_EPSILON;
      rafRef.current = settled ? null : requestAnimationFrame(tick);
    }

    function handlePointerMove(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      targetRef.current = {
        x: (event.clientX / window.innerWidth) * 100,
        y: (event.clientY / window.innerHeight) * 100,
      };
      rafRef.current ??= requestAnimationFrame(tick);
    }

    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      root.style.removeProperty("--cursor-glow-x");
      root.style.removeProperty("--cursor-glow-y");
    };
  }, []);

  return null;
}
