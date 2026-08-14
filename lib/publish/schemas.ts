import { z } from "zod";
import { PUBLISH_PROVIDERS } from "./types";

/**
 * Input caps mirror the rest of the app's brief/sample fields — this reaches
 * a route the same way an unauthenticated form field would, just gated
 * behind sign-in instead of a rate limit.
 */
export const CreatePublishTargetSchema = z.object({
  provider: z.enum(PUBLISH_PROVIDERS),
  name: z.string().trim().max(80).default(""),
  siteUrl: z.string().trim().min(1).max(300),
  username: z.string().trim().max(160).default(""),
  secret: z.string().trim().min(1).max(500),
});

export type CreatePublishTargetInput = z.infer<typeof CreatePublishTargetSchema>;

/**
 * Deliberately not the full Draft shape — see the doc comment on
 * `PublishArticle` in types.ts. The article cap mirrors SeoRequestSchema's
 * (lib/ai/schemas.ts): this is already-written content, not a field a user
 * types by hand, so the cap exists to bound one request's size rather than
 * to feel restrictive.
 */
export const PublishDraftRequestSchema = z.object({
  title: z.string().trim().max(300).default(""),
  markdown: z.string().trim().min(1).max(30_000),
  mode: z.enum(["draft", "publish"]).default("draft"),
  remoteId: z.string().trim().max(100).optional(),
});

export type PublishDraftRequestInput = z.infer<typeof PublishDraftRequestSchema>;
