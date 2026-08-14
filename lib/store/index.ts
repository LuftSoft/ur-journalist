import type { Brief, Outline, SeoMeta } from "@/lib/ai/schemas";
import type { PublishMode } from "@/lib/publish/types";

/** Where a draft was last published to one connected site. */
export type DocumentPublication = {
  remoteId: string;
  url: string;
  mode: PublishMode;
  publishedAt: number;
};

export type Draft = {
  id: string;
  createdAt: number;
  updatedAt: number;
  brief: Brief;
  outline: Outline | null;
  article: string;
  seo: SeoMeta | null;
  /** Keyed by publish_target_id — a draft can be republished to more than one site. */
  publications: Record<string, DocumentPublication>;
};

/**
 * The storage seam.
 *
 * Two implementations satisfy it: `localDraftStore` (anonymous visitors, and
 * anyone running without Supabase configured) and `createSupabaseDraftStore`
 * (signed in). `useDraftStore()` picks between them — nothing above this line
 * knows where drafts live.
 */
export interface DraftStore {
  list(): Promise<Draft[]>;
  get(id: string): Promise<Draft | null>;
  save(draft: Draft): Promise<void>;
  remove(id: string): Promise<void>;
}

export { localDraftStore } from "./local";
export { createSupabaseDraftStore } from "./supabase";

export function newDraft(brief: Brief): Draft {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    brief,
    outline: null,
    article: "",
    seo: null,
    publications: {},
  };
}
