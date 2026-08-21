import { anthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel, streamText } from "ai";
import { getTranslations } from "next-intl/server";

// generateText/streamText/generateObject/streamObject all share this shape;
// pulled from streamText's params rather than imported directly since the
// underlying type isn't re-exported from "ai" itself.
type ProviderCallOptions = Parameters<typeof streamText>[0]["providerOptions"];

// The SDK's own env var is GOOGLE_GENERATIVE_AI_API_KEY; GEMINI_API_KEY is
// what Google AI Studio actually hands you, so that's what .env documents.
const google = createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * The only module in the codebase that names a model provider.
 * Everything else asks for a tier and gets back a LanguageModel.
 *
 * Two tiers, because the outline and SEO calls are short and schema-constrained
 * — a small model does them at a fraction of the cost and half the latency.
 * Prose is the only place model quality is actually visible to the reader.
 */
export type ModelTier = "fast" | "quality";

const MODELS = {
  openai: { fast: "gpt-4.1-mini", quality: "gpt-4.1" },
  anthropic: { fast: "claude-haiku-4-5", quality: "claude-sonnet-5" },
  // "-latest" aliases, not pinned snapshots: this key's account tier rejects
  // gemini-2.5-flash/-flash-lite outright ("no longer available to new
  // users"), and pinning a fresh snapshot today just repeats that failure
  // whenever Google retires the next one. Pro is skipped for the same reason
  // flash-lite was originally chosen — tighter free-tier rate limits than
  // this app's own outline+article round trip can stay under.
  google: { fast: "gemini-flash-lite-latest", quality: "gemini-flash-latest" },
} as const;

export type ProviderId = keyof typeof MODELS;

export function activeProvider(): ProviderId {
  const raw = process.env.AI_PROVIDER?.toLowerCase();
  if (raw === "anthropic") return "anthropic";
  if (raw === "google") return "google";
  return "openai";
}

export function model(tier: ModelTier): LanguageModel {
  // Branching (rather than indexing with a union) keeps each provider's
  // model-id literal types intact.
  const provider = activeProvider();
  if (provider === "anthropic") return anthropic(MODELS.anthropic[tier]);
  if (provider === "google") return google(MODELS.google[tier]);
  return openai(MODELS.openai[tier]);
}

export function activeModelId(tier: ModelTier): string {
  return MODELS[activeProvider()][tier];
}

/**
 * Per-call provider options, spread into every generateText/streamText/
 * generateObject/streamObject call alongside `model()`.
 *
 * Gemini's "-latest" aliases resolve to thinking-enabled models, and thinking
 * tokens are drawn from the same maxOutputTokens budget as the answer. That's
 * invisible at the article cap (2600) but at the tight caps used for
 * outline/section/seo/chat (900/900/400/400) the model can spend the whole
 * budget deliberating and get truncated mid self-check, so the reply the
 * client sees is a fragment of the model's internal checklist rather than
 * content. These calls are short, structured generation, not multi-step
 * reasoning, so thinking earns nothing here — turn it off.
 */
export function providerCallOptions(): ProviderCallOptions {
  if (activeProvider() !== "google") return undefined;
  // 0 (fully off) is rejected outright by both the fast and quality Gemini
  // aliases in use here ("Request contains an invalid argument") — 128 is
  // the floor the API actually accepts. It still leaves the bulk of the
  // maxOutputTokens budget for the answer itself.
  return { google: { thinkingConfig: { thinkingBudget: 128 } } };
}

/** Hard ceilings. A public unauthenticated endpoint must never write a novel. */
export const TOKEN_CAPS = {
  outline: 900,
  article: 2600,
  section: 900,
  seo: 400,
  // Nobody needs an essay from a support widget, and short answers are the
  // ones that actually get read.
  chat: 400,
  // A structured profile, same shape of call as outline — short and capped.
  brandVoice: 700,
  // Up to 4 channels in one call (thread + linkedin + facebook + email), so
  // this sits well above the single-field caps above.
  repurpose: 1400,
} as const;

// Same reasoning as lib/guard.ts's own errorMessages(): no request-scoped
// locale outside a [locale] segment, so it's passed explicitly.
function errorMessages() {
  return getTranslations({ locale: "en", namespace: "errors" });
}

async function missingKeyReason(): Promise<string | null> {
  const provider = activeProvider();
  const key =
    provider === "anthropic"
      ? process.env.ANTHROPIC_API_KEY
      : provider === "google"
        ? process.env.GEMINI_API_KEY
        : process.env.OPENAI_API_KEY;
  if (!key) {
    const t = await errorMessages();
    return t("missingApiKey", { provider });
  }
  return null;
}

export async function generationDisabledReason(): Promise<string | null> {
  if (process.env.AI_KILL_SWITCH === "true") {
    const t = await errorMessages();
    return t("generationDisabled");
  }
  return missingKeyReason();
}

/**
 * The chat widget has its own switch as well as obeying the global one.
 *
 * Without this, turning off an abused support widget would also take down the
 * product demo — which is the thing the whole site exists to show.
 */
export async function chatDisabledReason(): Promise<string | null> {
  if (process.env.AI_KILL_SWITCH === "true" || process.env.CHAT_KILL_SWITCH === "true") {
    const t = await errorMessages();
    return t("chatDisabled");
  }
  return missingKeyReason();
}
