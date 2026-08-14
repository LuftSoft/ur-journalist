import type { Draft, DraftStore } from "./index";
import {
  normalizeArticle,
  normalizeBrief,
  normalizeOutline,
  normalizePublications,
  normalizeSeo,
  normalizeTimestamp,
} from "./normalize";

const KEY = "aiwriter.drafts.v1";
const MAX_DRAFTS = 20;

// Versioned key so a shape change is a no-op migration rather than a crash on
// stale data from a previous deploy.
type Stored = { version: 1; drafts: unknown[] };

/**
 * localStorage is user-editable and outlives deploys, so a draft written by an
 * older build can be any shape. Repair each one rather than trusting the cast —
 * see `normalize.ts`.
 */
function toDraft(raw: unknown): Draft | null {
  if (typeof raw !== "object" || raw === null) return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.id !== "string") return null;

  return {
    id: row.id,
    createdAt: normalizeTimestamp(row.createdAt),
    updatedAt: normalizeTimestamp(row.updatedAt),
    brief: normalizeBrief(row.brief),
    outline: normalizeOutline(row.outline),
    article: normalizeArticle(row.article),
    seo: normalizeSeo(row.seo),
    publications: normalizePublications(row.publications),
  };
}

function read(): Draft[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Stored;
    if (parsed?.version !== 1 || !Array.isArray(parsed.drafts)) return [];
    return parsed.drafts
      .map(toDraft)
      .filter((draft): draft is Draft => draft !== null);
  } catch {
    return [];
  }
}

function write(drafts: Draft[]): void {
  if (typeof window === "undefined") return;
  const trimmed = drafts
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_DRAFTS);
  try {
    const payload: Stored = { version: 1, drafts: trimmed };
    window.localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    // Quota exceeded — drop the oldest half rather than losing the newest work.
    try {
      const payload: Stored = {
        version: 1,
        drafts: trimmed.slice(0, Math.floor(MAX_DRAFTS / 2)),
      };
      window.localStorage.setItem(KEY, JSON.stringify(payload));
    } catch {
      // Storage is unavailable (private mode). Drafts stay in memory only.
    }
  }
}

export const localDraftStore: DraftStore = {
  async list() {
    return read().toSorted((a, b) => b.updatedAt - a.updatedAt);
  },

  async get(id) {
    return read().find((d) => d.id === id) ?? null;
  },

  async save(draft) {
    const drafts = read();
    const next = { ...draft, updatedAt: Date.now() };
    const index = drafts.findIndex((d) => d.id === draft.id);
    if (index === -1) drafts.push(next);
    else drafts[index] = next;
    write(drafts);
  },

  async remove(id) {
    write(read().filter((d) => d.id !== id));
  },
};
