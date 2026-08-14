import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draft, DraftStore } from "./index";
import {
  normalizeArticle,
  normalizeBrief,
  normalizeOutline,
  normalizePublications,
  normalizeSeo,
  normalizeTimestamp,
} from "./normalize";

/**
 * Deliberately loose: `brief`, `outline`, `seo` and `publications` are
 * `jsonb` columns, so Postgres guarantees they are valid JSON and nothing
 * about their shape. Typing them as the domain types here would be a claim
 * the database does not back — `normalize` is what makes it true.
 */
type DocumentRow = {
  id: string;
  created_at: string;
  updated_at: string;
  brief: unknown;
  outline: unknown;
  article: unknown;
  seo: unknown;
  publications: unknown;
};

const COLUMNS =
  "id, created_at, updated_at, brief, outline, article, seo, publications";

function toDraft(row: DocumentRow): Draft {
  return {
    id: row.id,
    createdAt: normalizeTimestamp(row.created_at),
    updatedAt: normalizeTimestamp(row.updated_at),
    brief: normalizeBrief(row.brief),
    outline: normalizeOutline(row.outline),
    article: normalizeArticle(row.article),
    seo: normalizeSeo(row.seo),
    publications: normalizePublications(row.publications),
  };
}

/**
 * The Phase 2 half of the DraftStore seam. Same interface as the localStorage
 * implementation, so nothing above `lib/store/` changes.
 *
 * user_id is passed explicitly rather than read from the client session because
 * insert needs it in the payload; RLS still checks it against auth.uid(), so a
 * wrong value here fails the write rather than writing to someone else's row.
 */
export function createSupabaseDraftStore(
  supabase: SupabaseClient,
  userId: string,
): DraftStore {
  return {
    async list() {
      const { data, error } = await supabase
        .from("documents")
        .select(COLUMNS)
        .order("updated_at", { ascending: false })
        .limit(50);

      if (error) throw new Error(error.message);
      return (data as DocumentRow[]).map(toDraft);
    },

    async get(id) {
      const { data, error } = await supabase
        .from("documents")
        .select(COLUMNS)
        .eq("id", id)
        .maybeSingle();

      if (error) throw new Error(error.message);
      return data ? toDraft(data as DocumentRow) : null;
    },

    async save(draft) {
      // Upsert on the primary key: the client mints the uuid when the draft is
      // created, so the first save inserts and every later one updates.
      const { error } = await supabase.from("documents").upsert(
        {
          id: draft.id,
          user_id: userId,
          brief: draft.brief,
          outline: draft.outline,
          article: draft.article,
          seo: draft.seo,
          publications: draft.publications,
        },
        { onConflict: "id" },
      );

      if (error) throw new Error(error.message);
    },

    async remove(id) {
      const { error } = await supabase.from("documents").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
  };
}
