import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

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
} as const;

export type ProviderId = keyof typeof MODELS;

export function activeProvider(): ProviderId {
  return process.env.AI_PROVIDER?.toLowerCase() === "anthropic"
    ? "anthropic"
    : "openai";
}

export function model(tier: ModelTier): LanguageModel {
  // Branching (rather than indexing with a union) keeps each provider's
  // model-id literal types intact.
  if (activeProvider() === "anthropic") return anthropic(MODELS.anthropic[tier]);
  return openai(MODELS.openai[tier]);
}

export function activeModelId(tier: ModelTier): string {
  return MODELS[activeProvider()][tier];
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
} as const;

function missingKeyReason(): string | null {
  const provider = activeProvider();
  const key =
    provider === "anthropic"
      ? process.env.ANTHROPIC_API_KEY
      : process.env.OPENAI_API_KEY;
  if (!key) {
    return `Server is missing the API key for the "${provider}" provider.`;
  }
  return null;
}

export function generationDisabledReason(): string | null {
  if (process.env.AI_KILL_SWITCH === "true") {
    return "Generation is temporarily disabled. Please try again later.";
  }
  return missingKeyReason();
}

/**
 * The chat widget has its own switch as well as obeying the global one.
 *
 * Without this, turning off an abused support widget would also take down the
 * product demo — which is the thing the whole site exists to show.
 */
export function chatDisabledReason(): string | null {
  if (process.env.AI_KILL_SWITCH === "true" || process.env.CHAT_KILL_SWITCH === "true") {
    return "Chat is temporarily unavailable. Email tanngoc.dev@gmail.com and you'll get a real answer.";
  }
  return missingKeyReason();
}
