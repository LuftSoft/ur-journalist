import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import spec from "@/public/openapi.json";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("apiDocs");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/docs/api" },
  };
}

// ---------------------------------------------------------------------------
// Minimal local types for exactly the subset of OpenAPI 3.1 this page reads
// out of public/openapi.json. Not a general-purpose OpenAPI type — the point
// of this page is to render *that specific file*, so growing this file stays
// cheaper than depending on a full (and much larger) `openapi-types` package
// for three endpoints.

type Ref = { $ref: string };
type OpenApiExample = { value?: unknown };
type OpenApiMediaType = { example?: unknown; examples?: Record<string, OpenApiExample> };
type OpenApiResponse = { description: string; content?: Record<string, OpenApiMediaType> };
type OpenApiParameter = {
  name: string;
  in: string;
  required?: boolean;
  // Optional per the OpenAPI spec itself, unlike a response's `description`
  // (always present on every response in this file) — the build broke on
  // exactly this the first time a path parameter (`GET /v1/jobs/{id}`'s
  // `id`) shipped without one.
  description?: string;
  schema?: { type?: string | string[]; maxLength?: number };
};
type OpenApiOperation = {
  operationId: string;
  summary: string;
  description: string;
  parameters?: (OpenApiParameter | Ref)[];
  requestBody?: { content?: Record<string, OpenApiMediaType> };
  responses: Record<string, OpenApiResponse | Ref>;
};
type OpenApiSpec = {
  paths: Record<string, Record<string, OpenApiOperation>>;
  components: {
    parameters: Record<string, OpenApiParameter>;
    responses: Record<string, OpenApiResponse>;
  };
};

const apiSpec = spec as unknown as OpenApiSpec;

function isRef(value: unknown): value is Ref {
  return Boolean(value) && typeof value === "object" && "$ref" in (value as object);
}

/** Resolves the two `$ref` shapes this file actually uses: `#/components/parameters/X` and `#/components/responses/X`. */
function resolveRef<T>(ref: string): T {
  const [, group, name] = ref.split("/").slice(1); // "#/components/X/Y" -> ["components","X","Y"]
  const bucket = (apiSpec.components as unknown as Record<string, Record<string, unknown>>)[group];
  return bucket[name] as T;
}

function resolve<T>(value: T | Ref): T {
  return isRef(value) ? resolveRef<T>(value.$ref) : value;
}

// ---------------------------------------------------------------- rendering

const METHOD_COLOR: Record<string, string> = {
  get: "text-info",
  post: "text-accent",
};

/** `**bold**` and `` `code` `` only — the two spans this file's own prose actually uses. See public/openapi.json if a third one is ever needed. */
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-ink-200">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.85em] text-accent">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

/**
 * Renders one `description`/`summary` string from public/openapi.json: plain
 * paragraphs, a `* ` bullet list, and one fenced code block, in whatever mix
 * that particular string uses. Not a general markdown renderer — this page's
 * only content source is the spec file, and its prose only ever uses these
 * three shapes (see public/openapi.json). Kept dependency-free and server-
 * only rather than reaching for `components/Markdown.tsx`, which is a client
 * component built for streaming article bodies on the paper surface, not
 * static reference prose in the site's own dark/light theme.
 */
function Prose({ text }: { text: string }) {
  const segments = text.split("```");
  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink-300">
      {segments.map((segment, i) =>
        i % 2 === 1 ? (
          <pre
            key={i}
            className="overflow-x-auto rounded-lg border border-ink-800 bg-ink-950 p-3 font-mono text-xs text-ink-300"
          >
            <code>{segment.replace(/^\n/, "").trimEnd()}</code>
          </pre>
        ) : (
          segment
            .split(/\n\n+/)
            .filter((block) => block.trim())
            .map((block, j) => {
              if (block.trim().startsWith("* ")) {
                const items = block.split(/\n(?=\* )/).map((line) => line.replace(/^\*\s*/, ""));
                return (
                  <ul key={`${i}-${j}`} className="list-disc space-y-1.5 pl-5">
                    {items.map((item, k) => (
                      <li key={k}>{renderInline(item)}</li>
                    ))}
                  </ul>
                );
              }
              return <p key={`${i}-${j}`}>{renderInline(block)}</p>;
            })
        ),
      )}
    </div>
  );
}

function CodeBlock({ value }: { value: unknown }) {
  return (
    <pre className="overflow-x-auto rounded-lg border border-ink-800 bg-ink-950 p-4 font-mono text-xs leading-relaxed text-ink-300">
      <code>{JSON.stringify(value, null, 2)}</code>
    </pre>
  );
}

/** The `example` (single) or `examples` (named, multiple) shape every OpenAPI media type here uses — never both on the same object. */
function firstExample(media: OpenApiMediaType | undefined): { label?: string; value: unknown }[] {
  if (!media) return [];
  if (media.example !== undefined) return [{ value: media.example }];
  if (media.examples) {
    return Object.entries(media.examples).map(([label, ex]) => ({ label, value: ex.value }));
  }
  return [];
}

function ParameterRow({ param }: { param: OpenApiParameter }) {
  return (
    <div className="border-t border-ink-800/70 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <code className="font-mono text-sm text-ink-200">{param.name}</code>
        <span className="rounded-full border border-ink-800 px-2 py-0.5 text-[0.7rem] uppercase tracking-wide text-ink-500">
          {param.in}
        </span>
        {param.required ? (
          <span className="text-[0.7rem] uppercase tracking-wide text-danger">required</span>
        ) : null}
      </div>
      {param.description ? (
        <div className="mt-1.5">
          <Prose text={param.description} />
        </div>
      ) : null}
    </div>
  );
}

function Operation({ path, method, op, t }: { path: string; method: string; op: OpenApiOperation; t: Awaited<ReturnType<typeof getTranslations<"apiDocs">>> }) {
  const requestMedia = op.requestBody?.content?.["application/json"];
  const requestExamples = firstExample(requestMedia);
  const responses = Object.entries(op.responses).map(([status, raw]) => ({ status, ...resolve<OpenApiResponse>(raw) }));
  const parameters = (op.parameters ?? []).map((p) => resolve<OpenApiParameter>(p));

  return (
    <section id={op.operationId} className="surface scroll-mt-24 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <span className={`font-mono text-xs font-semibold uppercase tracking-wide ${METHOD_COLOR[method] ?? "text-ink-300"}`}>
          {method}
        </span>
        <code className="font-mono text-sm text-ink-200">{path}</code>
      </div>
      <h3 className="mt-2 text-lg font-semibold text-ink-200">{op.summary}</h3>
      <div className="mt-3">
        <Prose text={op.description} />
      </div>

      {parameters.length > 0 ? (
        <div className="mt-5">
          <h4 className="text-xs font-medium uppercase tracking-wider text-accent">{t("parametersHeading")}</h4>
          <div className="mt-2">
            {parameters.map((param) => (
              <ParameterRow key={param.name} param={param} />
            ))}
          </div>
        </div>
      ) : null}

      {requestExamples.length > 0 ? (
        <div className="mt-5">
          <h4 className="text-xs font-medium uppercase tracking-wider text-accent">{t("requestHeading")}</h4>
          <div className="mt-2 space-y-3">
            {requestExamples.map((ex, i) => (
              <CodeBlock key={i} value={ex.value} />
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-5">
        <h4 className="text-xs font-medium uppercase tracking-wider text-accent">{t("responsesHeading")}</h4>
        <div className="mt-2 space-y-4">
          {responses.map(({ status, description, content }) => {
            const media = content?.["application/json"] ?? content?.["text/event-stream"];
            const examples = firstExample(media);
            return (
              <div key={status} className="rounded-lg border border-ink-800/70 p-3">
                <div className="flex items-baseline gap-2">
                  <code className="font-mono text-sm font-semibold text-ink-200">{status}</code>
                </div>
                <div className="mt-1.5">
                  <Prose text={description} />
                </div>
                {examples.map((ex, i) => (
                  <div key={i} className="mt-2">
                    {ex.label ? <p className="mb-1 text-xs text-ink-500">{ex.label}</p> : null}
                    <CodeBlock value={ex.value} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// Hand-curated, not derived from the spec file: the spec's own error
// responses are scattered across per-operation $refs and a couple of inline
// 502s, which is the right shape for "what can *this* route return" but the
// wrong shape for "what does *this code* mean" — a single flat reference
// table a caller's error handler is actually written against.
const ERROR_CODES: { code: string; status: number; meaning: string }[] = [
  { code: "unauthorized", status: 401, meaning: "Missing, malformed, or invalid/revoked bearer key." },
  { code: "invalid_request", status: 400, meaning: "The request body doesn't match the expected shape (see `issues`)." },
  { code: "invalid_idempotency_key", status: 400, meaning: "Idempotency-Key exceeds 200 characters." },
  { code: "idempotency_key_reused", status: 422, meaning: "This Idempotency-Key was already used with a different request body." },
  { code: "request_in_progress", status: 409, meaning: "A concurrent request with the same Idempotency-Key hasn't finished yet — retry shortly." },
  { code: "rate_limited", status: 429, meaning: "This key's daily quota is exhausted." },
  { code: "generation_disabled", status: 503, meaning: "This deployment has no model provider configured." },
  { code: "queue_unavailable", status: 503, meaning: "This deployment is missing its job-queue configuration (QSTASH_TOKEN)." },
  { code: "queue_failed", status: 502, meaning: "The job could not be queued — a transient failure on this app's side. Safe to retry." },
  { code: "generation_failed", status: 502, meaning: "The model failed to produce a result." },
  { code: "generation_incomplete", status: 200, meaning: "SSE only, as an `error` frame, not an HTTP status: the model stopped before finishing." },
  { code: "not_found", status: 404, meaning: "No job with that id, or it belongs to a different user's key." },
];

export default async function ApiDocsPage() {
  const t = await getTranslations("apiDocs");

  return (
    <main id="main" className="mx-auto w-full max-w-[64rem] px-5 pb-24 pt-10 sm:px-8">
      <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-ink-800 bg-ink-900/70 px-3 py-1 text-xs text-ink-400">
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-accent shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-accent)_22%,transparent)]"
        />
        {t("eyebrow")}
      </p>
      <h1 className="text-balance text-3xl font-semibold tracking-tight text-ink-200 sm:text-4xl">
        {t("heading")}
      </h1>
      <div className="mt-4 max-w-2xl text-pretty text-sm leading-relaxed text-ink-300 sm:text-base">
        {t.rich("intro", { code: (chunks) => <code className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.85em] text-accent">{chunks}</code> })}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          href="/app"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
        >
          {t("createKeyCta")}
        </Link>
        <a
          href="/openapi.json"
          className="inline-flex h-10 items-center justify-center rounded-lg border border-ink-700 px-4 text-sm font-medium text-ink-200 transition-colors hover:border-ink-600 hover:bg-ink-850 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
        >
          {t("downloadSpec")}
        </a>
        <a
          href="/outline-public-api.postman_collection.json"
          className="inline-flex h-10 items-center justify-center rounded-lg border border-ink-700 px-4 text-sm font-medium text-ink-200 transition-colors hover:border-ink-600 hover:bg-ink-850 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
        >
          {t("downloadPostman")}
        </a>
      </div>

      {/* --------------------------------------------------------- auth / rate limits / idempotency */}
      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        <div className="surface p-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-accent">{t("authHeading")}</h2>
          <div className="mt-2 text-sm leading-relaxed text-ink-300">
            {t.rich("authBody", { code: (chunks) => <code className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.8em] text-accent">{chunks}</code> })}
          </div>
        </div>
        <div className="surface p-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-accent">{t("rateLimitsHeading")}</h2>
          <div className="mt-2 text-sm leading-relaxed text-ink-300">
            {t.rich("rateLimitsBody", { code: (chunks) => <code className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.8em] text-accent">{chunks}</code> })}
          </div>
        </div>
        <div className="surface p-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-accent">{t("idempotencyHeading")}</h2>
          <div className="mt-2 text-sm leading-relaxed text-ink-300">
            {t.rich("idempotencyBody", { code: (chunks) => <code className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.8em] text-accent">{chunks}</code> })}
          </div>
        </div>
      </div>

      {/* --------------------------------------------------------------- endpoints, generated from public/openapi.json */}
      <h2 className="mb-4 mt-12 text-xl font-semibold text-ink-200">{t("endpointsHeading")}</h2>
      <div className="space-y-6">
        {Object.entries(apiSpec.paths).flatMap(([path, methods]) =>
          Object.entries(methods).map(([method, op]) => (
            <Operation key={`${method}-${path}`} path={path} method={method} op={op} t={t} />
          )),
        )}
      </div>

      {/* --------------------------------------------------------------------------------- error reference */}
      <h2 className="mb-2 mt-12 text-xl font-semibold text-ink-200">{t("errorsHeading")}</h2>
      <div className="mb-4 text-sm leading-relaxed text-ink-300">
        {t.rich("errorsIntro", {
          code: (chunks) => <code className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.85em] text-accent">{chunks}</code>,
          shape: () => (
            <code className="rounded bg-ink-850 px-1 py-0.5 font-mono text-[0.85em] text-accent">
              {"{ error: { code, message, issues? } }"}
            </code>
          ),
        })}
      </div>
      <div className="surface overflow-x-auto p-0">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-ink-800 text-xs uppercase tracking-wider text-ink-500">
              <th className="px-4 py-3 font-medium">{t("errorsTableCode")}</th>
              <th className="px-4 py-3 font-medium">{t("errorsTableStatus")}</th>
              <th className="px-4 py-3 font-medium">{t("errorsTableMeaning")}</th>
            </tr>
          </thead>
          <tbody>
            {ERROR_CODES.map((row) => (
              <tr key={row.code} className="border-b border-ink-800/60 last:border-b-0">
                <td className="px-4 py-3">
                  <code className="font-mono text-xs text-accent">{row.code}</code>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-ink-400">{row.status}</td>
                <td className="px-4 py-3 text-ink-300">{row.meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
