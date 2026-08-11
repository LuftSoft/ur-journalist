"use client";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { browserSupabase } from "@/lib/supabase/client";

type SessionValue = {
  supabase: SupabaseClient | null;
  user: User | null;
  /** False until the initial session lookup settles, so the UI can avoid flicker. */
  ready: boolean;
  /** Whether a Supabase project is configured at all. */
  enabled: boolean;
};

const SessionContext = createContext<SessionValue>({
  supabase: null,
  user: null,
  ready: true,
  enabled: false,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  // Lazy initialiser: browserSupabase() should run once, not on every render.
  const [supabase] = useState(() => browserSupabase());
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(() => supabase === null);

  useEffect(() => {
    if (!supabase) return;

    let cancelled = false;

    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return;
      setUser(data.user ?? null);
      setReady(true);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        setReady(true);
      },
    );

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, [supabase]);

  const value = useMemo<SessionValue>(
    () => ({ supabase, user, ready, enabled: supabase !== null }),
    [supabase, user, ready],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  return useContext(SessionContext);
}
