"use client";

import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";

export type Step = "brief" | "outline" | "article";

const STEP_IDS: Step[] = ["brief", "outline", "article"];

/**
 * The outline-approval step is the entire product pitch, and the studio never
 * said so — the left rail just had "Step 1 — the brief" printed on one card
 * and nothing anywhere named steps 2 and 3. This shows the whole path up
 * front, so a first-time visitor knows the outline gate is coming instead of
 * discovering it.
 *
 * Purely a display of `step`; it is not a navigation control. Jumping back to
 * the brief means discarding a generated outline, which is what the explicit
 * "Start over" button in OutlineEditor is for.
 */
export function StepRail({ step }: { step: Step }) {
  const t = useTranslations("studio.stepRail");
  const activeIndex = STEP_IDS.findIndex((id) => id === step);

  return (
    <ol
      aria-label={t("progress")}
      className="flex w-full min-w-0 items-center gap-2 sm:gap-3"
    >
      {STEP_IDS.map((id, index) => {
        const done = index < activeIndex;
        const current = index === activeIndex;

        return (
          <li
            key={id}
            aria-current={current ? "step" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  "relative grid size-7 shrink-0 place-items-center rounded-full border text-[0.7rem] font-medium transition-colors duration-300",
                  done && "border-accent-dim bg-accent-dim/25 text-accent",
                  current && "border-accent bg-accent text-on-accent",
                  !done && !current && "border-ink-700 text-ink-500",
                )}
              >
                {current ? (
                  <motion.span
                    layoutId="step-halo"
                    className="absolute -inset-1 rounded-full ring-2 ring-accent/25"
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  />
                ) : null}
                {done ? "✓" : index + 1}
              </span>

              <div className="min-w-0">
                <p
                  className={cn(
                    "truncate text-sm font-medium transition-colors duration-300",
                    current || done ? "text-ink-200" : "text-ink-500",
                  )}
                >
                  {t(`${id}.label`)}
                </p>
                <p className="hidden truncate text-[0.7rem] text-ink-600 sm:block">
                  {t(`${id}.hint`)}
                </p>
              </div>
            </div>

            {index < STEP_IDS.length - 1 ? (
              <span
                aria-hidden="true"
                className="relative mx-1 hidden h-px min-w-4 flex-1 bg-ink-800 sm:block"
              >
                <motion.span
                  className="absolute inset-y-0 left-0 bg-accent-dim"
                  initial={false}
                  animate={{ width: index < activeIndex ? "100%" : "0%" }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                />
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
