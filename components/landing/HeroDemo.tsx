import { getTranslations } from "next-intl/server";

// `labelKey` is a stable React key only — these rows render as abstract bars,
// never as text, so there's nothing here for messages/en.json to translate.
const OUTLINE_ROWS = [
  { width: "78%", labelKey: "sharding" },
  { width: "64%", labelKey: "breaksFirst" },
  { width: "83%", labelKey: "cheaperFixes" },
  { width: "58%", labelKey: "shardingAnswer" },
] as const;

const ARTICLE_LINES = [
  "94%", "88%", "72%", "0", "91%", "85%", "79%", "64%", "0", "89%", "76%",
];

/**
 * The outline-becomes-article loop.
 *
 * A Server Component with zero client JS — every moving part is a CSS keyframe.
 * The container is fixed-height on purpose: nothing here may shift layout.
 */
export async function HeroDemo() {
  const t = await getTranslations("landing.heroDemo");
  return (
    <div
      aria-hidden="true"
      className="hero-demo relative h-[19rem] w-full overflow-hidden rounded-2xl border border-ink-800 bg-ink-900/70 p-4 sm:h-[21rem]"
    >
      <div className="grid h-full grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-4">
        {/* Outline rail */}
        <div className="relative">
          <span className="mb-3 block font-mono text-[0.6rem] uppercase tracking-wider text-ink-600">
            {t("outlineLabel")}
          </span>

          <span className="hero-demo-caret absolute left-0 top-7 block h-4 w-0.5 rounded-full bg-accent" />

          <ul className="flex flex-col gap-4 pl-2.5">
            {OUTLINE_ROWS.map((row, index) => (
              <li
                key={row.labelKey}
                className="hero-demo-row flex flex-col gap-1.5"
                style={{ "--i": index } as React.CSSProperties}
              >
                <span
                  className="block h-1.5 rounded-full bg-ink-600"
                  style={{ width: row.width }}
                />
                <span className="block h-1 w-1/2 rounded-full bg-ink-700" />
              </li>
            ))}
          </ul>
        </div>

        {/* Paper */}
        <div className="min-w-0 rounded-xl border border-paper-edge/40 bg-paper p-4">
          <span className="mb-3 block h-2.5 w-3/5 rounded-full bg-paper-ink/70" />
          <div className="flex flex-col gap-2">
            {ARTICLE_LINES.map((width, index) =>
              width === "0" ? (
                <span key={index} className="block h-1.5" />
              ) : (
                <span
                  key={index}
                  className="hero-demo-line block h-1.5 rounded-full bg-paper-muted/35"
                  style={
                    { width, "--i": index } as React.CSSProperties
                  }
                />
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
