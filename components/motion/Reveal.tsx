"use client";

import { motion, useReducedMotion, type Variants } from "motion/react";
import type { ReactNode } from "react";

const VARIANTS: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0 },
};

type RevealTag = "div" | "section";

// A narrow, explicit prop list rather than `HTMLAttributes<HTMLElement>`:
// framer-motion's own event props (onAnimationStart, onDrag, ...) collide in
// type with the DOM's identically-named ones, so spreading the full
// `HTMLAttributes` type through a motion component doesn't typecheck. Every
// call site in this app only ever passes these.
type RevealProps = {
  children: ReactNode;
  delay?: number;
  /** Renders as this tag instead of a wrapping div — for `<section aria-labelledby>` etc., where the semantic element itself needs to be the animated one, not an extra div around it. */
  as?: RevealTag;
  className?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-label"?: string;
};

/**
 * Scroll-triggered section reveal, replacing the old CSS-only `.reveal`
 * (`animation-timeline: view()`), which needed an `@supports` fallback for
 * browsers without scroll-driven animation support. `whileInView` runs on
 * IntersectionObserver instead, so it behaves identically everywhere Next 16
 * targets, and reduced motion is handled explicitly below rather than by a
 * separate CSS media query duplicating this one's logic.
 */
export function Reveal({ children, delay = 0, as = "div", ...rest }: RevealProps) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    const Static = as;
    return <Static {...rest}>{children}</Static>;
  }

  const MotionTag = motion[as];

  return (
    <MotionTag
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.2, margin: "0px 0px -10% 0px" }}
      variants={VARIANTS}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }}
      {...rest}
    >
      {children}
    </MotionTag>
  );
}
