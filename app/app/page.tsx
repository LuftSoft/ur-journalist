import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { Studio } from "@/components/generator/Studio";
import { Reveal } from "@/components/motion/Reveal";
import { activeProvider } from "@/lib/ai/provider";
import { STEPS } from "@/lib/landing/content";

export const metadata: Metadata = {
  title: "Write an article — Outline",
  description:
    "Describe a topic, approve the outline, and watch the article get written section by section.",
  alternates: { canonical: "/app" },
};

export default function AppPage() {
  // Read on the server so the badge cannot leak a key and costs no client JS.
  const provider = activeProvider();

  return (
    <main
      id="main"
      className="mx-auto w-full max-w-[86rem] px-5 pb-24 pt-6 sm:px-8"
    >
      {/* One header row, not two stacked ones: the auth control used to float
          alone above the title with nothing beside it, which read as a stray
          button rather than part of the page. */}
      <header className="mb-9 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 max-w-2xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-ink-800 bg-ink-900/70 px-3 py-1 text-xs text-ink-400">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-accent shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-accent)_22%,transparent)]"
            />
            Free to try · no signup · running on {provider}
          </p>

          <h1 className="text-balance text-3xl font-semibold leading-[1.1] tracking-tight text-ink-200 sm:text-4xl">
            Plan it, then write it.
          </h1>
          <p className="mt-3 max-w-lg text-pretty text-sm leading-relaxed text-ink-400">
            The outline comes first and it&rsquo;s yours to edit. Nothing gets
            written until you approve the shape.
          </p>
        </div>

        <div className="shrink-0 sm:pb-1">
          <AuthPanel />
        </div>
      </header>

      <section id="studio" className="scroll-mt-6">
        <h2 className="sr-only">Article writer</h2>
        <Studio />
      </section>

      <Reveal>
        <section
          aria-labelledby="how"
          className="rule-top mt-20 pt-12"
        >
          <h2
            id="how"
            className="text-xs font-medium uppercase tracking-wider text-accent"
          >
            How it works
          </h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="min-w-0">
                <span className="font-mono text-xs text-ink-600">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-1.5 text-base font-medium text-ink-200">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-400">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </Reveal>
    </main>
  );
}
