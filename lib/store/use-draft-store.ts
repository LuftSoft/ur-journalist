"use client";

import { useMemo } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { createSupabaseDraftStore, localDraftStore, type DraftStore } from ".";

/**
 * Signed in → Supabase. Anonymous, or no Supabase project configured →
 * localStorage. Callers get a DraftStore either way and never branch on it.
 */
export function useDraftStore(): { store: DraftStore; isRemote: boolean } {
  const { supabase, user } = useSession();

  return useMemo(() => {
    if (supabase && user) {
      return {
        store: createSupabaseDraftStore(supabase, user.id),
        isRemote: true,
      };
    }
    return { store: localDraftStore, isRemote: false };
  }, [supabase, user]);
}
