import type { Metadata } from "next";
import Link from "next/link";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { Studio } from "@/components/generator/Studio";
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
      <div className="mb-8 flex min-w-0 flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="rounded text-sm font-medium text-ink-300 transition-colors hover:text-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
        >
          ← Outline
        </Link>
        <AuthPanel />
      </div>

      <header className="mb-10 max-w-3xl">
        <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-ink-800 bg-ink-900 px-3 py-1 text-xs text-ink-400">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
          Free to try · no signup · running on {provider}
        </p>

        <h1 className="text-balance text-3xl font-semibold leading-[1.1] tracking-tight text-ink-200 sm:text-4xl">
          Plan it, then write it.
        </h1>
      </header>

      <section id="studio" className="scroll-mt-6">
        <h2 className="sr-only">Article writer</h2>
        <Studio />
      </section>

      <section
        aria-labelledby="how"
        className="mt-20 border-t border-ink-800 pt-12"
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
    </main>
  );
}
