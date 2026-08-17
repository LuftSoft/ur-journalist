"use client";

import Link from "next/link";
import { useRef } from "react";

const PULL = 0.28;
const MAX = 10;

/**
 * Pointer-follow on the primary CTA.
 *
 * Writes CSS custom properties on a ref instead of setting React state — a
 * pointer move fires dozens of times a second and none of them should cause a
 * render. Skipped entirely for coarse pointers and reduced-motion users.
 */
export function MagneticCta({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement>(null);

  function handleMove(event: React.PointerEvent<HTMLAnchorElement>) {
    const node = ref.current;
    if (!node || event.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const box = node.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);

    node.style.setProperty(
      "--mx",
      String(Math.max(-MAX, Math.min(MAX, dx * PULL))),
    );
    node.style.setProperty(
      "--my",
      String(Math.max(-MAX, Math.min(MAX, dy * PULL))),
    );
  }

  function reset() {
    const node = ref.current;
    if (!node) return;
    node.style.setProperty("--mx", "0");
    node.style.setProperty("--my", "0");
  }

  return (
    <Link
      ref={ref}
      href={href}
      onPointerMove={handleMove}
      onPointerLeave={reset}
      onBlur={reset}
      className="magnetic inline-flex h-12 items-center justify-center rounded-lg bg-accent px-7 text-[0.95rem] font-medium text-on-accent hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
    >
      {children}
    </Link>
  );
}
