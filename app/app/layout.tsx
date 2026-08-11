import { SessionProvider } from "@/components/auth/SessionProvider";

/**
 * Auth lives here rather than in the root layout on purpose.
 *
 * SessionProvider pulls in @supabase/ssr and supabase-js. In the root layout
 * that cost is paid by every route — including the marketing landing, which has
 * no notion of a signed-in user. Scoping it to /app keeps the Supabase client
 * out of the landing bundle entirely.
 */
export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SessionProvider>{children}</SessionProvider>;
}
