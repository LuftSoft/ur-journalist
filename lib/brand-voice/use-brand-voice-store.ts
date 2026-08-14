"use client";

import { useMemo } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { createBrandVoiceStore, type BrandVoiceStore } from "./store";

/**
 * Same shape as useDraftStore, minus the anonymous branch: brand voice has no
 * localStorage implementation (see store.ts), so signed-out visitors simply
 * get `store: null` and the panel shows a sign-in prompt instead of a list.
 */
export function useBrandVoiceStore(): {
  store: BrandVoiceStore | null;
  isRemote: boolean;
} {
  const { supabase, user } = useSession();

  return useMemo(() => {
    if (supabase && user) {
      return { store: createBrandVoiceStore(supabase, user.id), isRemote: true };
    }
    return { store: null, isRemote: false };
  }, [supabase, user]);
}
