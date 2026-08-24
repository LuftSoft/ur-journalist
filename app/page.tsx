import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChatWidget } from "@/components/chat/ChatWidget";
import { CursorGlow } from "@/components/landing/CursorGlow";
import { HeroDemo } from "@/components/landing/HeroDemo";
import { MagneticCta } from "@/components/landing/MagneticCta";
import { Reveal } from "@/components/motion/Reveal";
import {
  FAQ_IDS,
  FEATURE_IDS,
  PERSONA_IDS,
  STEP_IDS,
} from "@/lib/landing/content";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/" },
  };
}

const WALL_LINES = [
  "96%",
  "91%",
  "94%",
  "88%",
  "97%",
  "90%",
  "93%",
  "86%",
  "95%",
];

export default async function Landing() {
  const t = await getTranslations("landing");

  // {value} is a fact, not language-dependent text — only the {labelKey}
  // resolves through the dictionary.
  const HERO_PROOF = [
    { value: "2", labelKey: "proofLanguages" },
    { value: "~40s", labelKey: "proofSpeed" },
    { value: "1", labelKey: "proofSections" },
    { value: "0", labelKey: "proofSignup" },
  ] as const;

  const steps = STEP_IDS.map((id) => ({
    id,
    title: t(`steps.${id}.title`),
    body: t(`steps.${id}.body`),
  }));
  const features = FEATURE_IDS.map((id) => ({
    id,
    title: t(`features.${id}.title`),
    body: t(`features.${id}.body`),
  }));
  const personas = PERSONA_IDS.map((id) => ({
    id,
    title: t(`personas.${id}.title`),
    body: t(`personas.${id}.body`),
  }));
  const faq = FAQ_IDS.map((id) => ({
    id,
    question: t(`faq.${id}.question`),
    answer: t(`faq.${id}.answer`),
  }));

  return (
    <main
      id="main"
      className="mx-auto w-full max-w-[76rem] px-5 pb-24 pt-10 sm:px-8"
    >
      <CursorGlow />
      {/* ------------------------------------------------------------ hero */}
      <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="min-w-0">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-ink-800 bg-ink-900/70 px-3 py-1 text-xs text-ink-400">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-accent shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-accent)_22%,transparent)]"
            />
            {t("badge")}
          </p>

          <h1 className="text-balance text-4xl font-semibold leading-[1.06] tracking-tight text-ink-200 sm:text-5xl lg:text-[3.4rem]">
            {t("hero.titleLine1")}
            <span className="block text-accent">{t("hero.titleLine2")}</span>
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-ink-300 sm:text-lg">
            {t("hero.subtitle")}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <MagneticCta href="/app">{t("hero.ctaPrimary")}</MagneticCta>
            <a
              href="#how"
              className="inline-flex h-12 items-center justify-center rounded-lg border border-ink-700 px-6 text-[0.95rem] font-medium text-ink-200 transition-colors hover:border-ink-600 hover:bg-ink-850 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
            >
              {t("hero.ctaSecondary")}
            </a>
          </div>

          {/* The hero used to end at the buttons, which left a column of empty
              black beside a short demo card. These are the four facts someone
              actually decides on, and they earn the space the gap was
              wasting. */}
          <ul className="mt-10 grid max-w-lg grid-cols-2 gap-x-6 gap-y-3 border-t border-ink-800/70 pt-6 sm:grid-cols-4 sm:gap-x-4">
            {HERO_PROOF.map((item) => (
              <li key={item.labelKey} className="min-w-0">
                <p className="font-mono text-[0.95rem] text-accent">
                  {item.value}
                </p>
                <p className="mt-0.5 text-[0.72rem] leading-snug text-ink-500">
                  {t(`hero.${item.labelKey}`)}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0">
          <HeroDemo />
        </div>
      </section>

      {/* ------------------------------------------------------ difference */}
      <Reveal
        as="section"
        aria-labelledby="difference"
        className="rule-top mt-28 pt-14"
      >
        <h2
          id="difference"
          className="max-w-2xl text-balance text-2xl font-semibold tracking-tight text-ink-200 sm:text-3xl"
        >
          {t("difference.heading")}
        </h2>

        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          <div className="scrub-out surface p-5">
            <span className="mb-4 block font-mono text-[0.65rem] uppercase tracking-wider text-ink-600">
              {t("difference.everyoneElse")}
            </span>
            <div aria-hidden="true" className="flex flex-col gap-2.5">
              {WALL_LINES.map((width, index) => (
                <span
                  key={index}
                  className="block h-1.5 rounded-full bg-ink-700"
                  style={{ width }}
                />
              ))}
            </div>
            <p className="mt-5 text-sm leading-relaxed text-ink-400">
              {t("difference.everyoneElseBody")}
            </p>
          </div>

          <div className="scrub-in surface border-accent-dim/70 p-5">
            <span className="mb-4 block font-mono text-[0.65rem] uppercase tracking-wider text-accent">
              {t("difference.here")}
            </span>
            <div aria-hidden="true" className="flex flex-col gap-3.5">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="flex flex-col gap-1.5">
                  <span
                    className="block h-1.5 rounded-full bg-accent/70"
                    style={{ width: `${72 - row * 6}%` }}
                  />
                  <span className="ml-3 block h-1 w-1/2 rounded-full bg-ink-700" />
                </div>
              ))}
            </div>
            <p className="mt-5 text-sm leading-relaxed text-ink-300">
              {t("difference.hereBody")}
            </p>
          </div>
        </div>
      </Reveal>

      {/* ---------------------------------------------------- how it works */}
      <Reveal
        as="section"
        aria-labelledby="how-title"
        id="how"
        className="rule-top mt-28 scroll-mt-8 pt-14"
      >
        <h2
          id="how-title"
          className="text-xs font-medium uppercase tracking-wider text-accent"
        >
          {t("how.heading")}
        </h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.id} className="min-w-0">
              <span className="font-mono text-xs text-ink-600">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-2 text-lg font-medium text-ink-200">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-400">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </Reveal>

      {/* ------------------------------------------------------- features */}
      <Reveal
        as="section"
        aria-labelledby="features"
        className="rule-top mt-28 pt-14"
      >
        <h2
          id="features"
          className="text-xs font-medium uppercase tracking-wider text-accent"
        >
          {t("featuresHeading")}
        </h2>
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <li key={feature.id} className="surface surface-lift min-w-0 p-5">
              <h3 className="text-base font-medium text-ink-200">
                {feature.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-400">
                {feature.body}
              </p>
            </li>
          ))}
        </ul>
      </Reveal>

      {/* ------------------------------------------------------- personas */}
      <Reveal
        as="section"
        aria-labelledby="who"
        className="rule-top mt-28 pt-14"
      >
        <h2
          id="who"
          className="text-xs font-medium uppercase tracking-wider text-accent"
        >
          {t("personasHeading")}
        </h2>
        <ul className="mt-8 grid gap-8 sm:grid-cols-3">
          {personas.map((persona) => (
            <li key={persona.id} className="min-w-0">
              <h3 className="text-lg font-medium text-ink-200">
                {persona.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-400">
                {persona.body}
              </p>
            </li>
          ))}
        </ul>
      </Reveal>

      {/* --------------------------------------------------------- pricing */}
      <Reveal
        as="section"
        aria-labelledby="pricing"
        className="rule-top mt-28 pt-14"
      >
        <h2
          id="pricing"
          className="text-xs font-medium uppercase tracking-wider text-accent"
        >
          {t("pricing.heading")}
        </h2>
        <div className="surface mt-8 max-w-xl p-6">
          <p className="text-2xl font-semibold tracking-tight text-ink-200">
            {t("pricing.title")}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-400">
            {t("pricing.body")}
          </p>
          <div className="mt-6">
            <Link
              href="/app"
              className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-5 text-sm font-medium text-on-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
            >
              {t("pricing.cta")}
            </Link>
          </div>
        </div>
      </Reveal>

      {/* ------------------------------------------------------------- faq */}
      <Reveal
        as="section"
        aria-labelledby="faq"
        className="rule-top mt-28 pt-14"
      >
        <h2
          id="faq"
          className="text-xs font-medium uppercase tracking-wider text-accent"
        >
          {t("faqHeading")}
        </h2>
        <div className="mt-8 max-w-3xl">
          {faq.map((item) => (
            <details
              key={item.id}
              className="group border-b border-ink-800/80 py-4"
            >
              <summary className="flex cursor-pointer list-none items-start gap-3 rounded text-base font-medium text-ink-200 transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-ink-950 marker:content-none">
                {/* A <details> with no affordance reads as plain text until
                    someone happens to click it. */}
                <svg
                  viewBox="0 0 12 12"
                  width="11"
                  height="11"
                  aria-hidden="true"
                  className="mt-[0.42rem] shrink-0 text-ink-500 transition-transform duration-200 group-open:rotate-90 group-open:text-accent"
                >
                  <path
                    d="M4 2 L8.5 6 L4 10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="min-w-0">{item.question}</span>
              </summary>
              <p className="ml-[1.4rem] mt-3 max-w-2xl text-sm leading-relaxed text-ink-400">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </Reveal>

      {/* ----------------------------------------------------------- close */}
      <Reveal as="section" className="surface mt-28 px-6 py-12 text-center">
        <h2 className="text-balance text-2xl font-semibold tracking-tight text-ink-200 sm:text-3xl">
          {t("close.heading")}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-400">
          {t("close.body")}
        </p>
        <div className="mt-7 flex justify-center">
          <MagneticCta href="/app">{t("close.cta")}</MagneticCta>
        </div>
      </Reveal>

      <footer className="rule-top mt-20 flex flex-col gap-4 pt-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-400">
          {t("footer.builtByPrefix")}{" "}
          <a
            href="https://tan-ngoc.is-a.dev/"
            className="rounded text-ink-200 underline decoration-ink-600 underline-offset-4 transition-colors hover:decoration-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
          >
            Ngoc Bui
          </a>
          {t("footer.builtBySuffix")}
        </p>
        <a
          href="mailto:tanngoc.dev@gmail.com"
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-ink-700 px-5 text-sm font-medium text-ink-200 transition-colors hover:border-ink-600 hover:bg-ink-850 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
        >
          {t("footer.getInTouch")}
        </a>
      </footer>

      <ChatWidget />
    </main>
  );
}
