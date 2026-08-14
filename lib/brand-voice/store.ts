import type { SupabaseClient } from "@supabase/supabase-js";
import { BrandVoiceProfileSchema, type BrandVoiceProfile } from "@/lib/ai/schemas";

export type BrandVoice = {
  id: string;
  name: string;
  profile: BrandVoiceProfile;
  createdAt: number;
  updatedAt: number;
};

/**
 * jsonb the same way `documents.brief` is: the table guarantees valid JSON,
 * not the shape. `.catch(null)` mirrors normalize.ts's StoredOutlineSchema —
 * a profile that fails validation is dropped back to the schema's own
 * "nothing extracted yet" shape rather than crashing the panel that renders
 * it.
 */
const EMPTY_PROFILE: BrandVoiceProfile = {
  averageSentenceLength: "medium",
  person: "second",
  formality: 3,
  vocabulary: [],
  bannedWords: [],
  structuralHabits: [],
  exampleOpenings: [],
};

const StoredProfileSchema = BrandVoiceProfileSchema.catch(EMPTY_PROFILE);

type BrandVoiceRow = {
  id: string;
  name: string;
  profile: unknown;
  created_at: string;
  updated_at: string;
};

const COLUMNS = "id, name, profile, created_at, updated_at";

function toTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function toBrandVoice(row: BrandVoiceRow): BrandVoice {
  return {
    id: row.id,
    name: row.name || "Untitled voice",
    profile: StoredProfileSchema.parse(row.profile),
    createdAt: toTimestamp(row.created_at),
    updatedAt: toTimestamp(row.updated_at),
  };
}

export interface BrandVoiceStore {
  list(): Promise<BrandVoice[]>;
  save(voice: { id: string; name: string; profile: BrandVoiceProfile }): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * Signed-in only — unlike drafts, there's no localStorage fallback. A brand
 * voice is meant to persist and be reused across sessions; a copy that lives
 * only in one browser's storage until it's cleared doesn't serve that job, so
 * the feature is gated on having an account rather than half-built for
 * anonymous visitors too.
 */
export function createBrandVoiceStore(
  supabase: SupabaseClient,
  userId: string,
): BrandVoiceStore {
  return {
    async list() {
      const { data, error } = await supabase
        .from("brand_voices")
        .select(COLUMNS)
        .order("updated_at", { ascending: false });

      if (error) throw new Error(error.message);
      return (data as BrandVoiceRow[]).map(toBrandVoice);
    },

    async save(voice) {
      const { error } = await supabase.from("brand_voices").upsert(
        {
          id: voice.id,
          user_id: userId,
          name: voice.name,
          profile: voice.profile,
        },
        { onConflict: "id" },
      );

      if (error) throw new Error(error.message);
    },

    async remove(id) {
      const { error } = await supabase.from("brand_voices").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
  };
}
