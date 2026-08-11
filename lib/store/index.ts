import type { Brief, Outline, SeoMeta } from "@/lib/ai/schemas";

export type Draft = {
  id: string;
  createdAt: number;
  updatedAt: number;
  brief: Brief;
  outline: Outline | null;
  article: string;
  seo: SeoMeta | null;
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
  };
}
