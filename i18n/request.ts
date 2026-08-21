import { getRequestConfig } from "next-intl/server";

/**
 * Single fixed locale — see ROADMAP.md's "i18n infrastructure + brand
 * redesign" entry for the full reasoning: URL-segment routing
 * (`app/[locale]/...`) is deliberately out of scope while there's only one
 * locale, since it would mean merging `next-intl`'s middleware into
 * `proxy.ts`'s Supabase session-refresh logic (a previously-buggy area —
 * see ROADMAP.md's Phase 2 origin/redirect bug) for no visible benefit
 * today. When a second locale is added for real, this is the file that
 * grows a `requestLocale` lookup; every call site that already imports
 * `next-intl` (`useTranslations`, `getTranslations`) is unaffected.
 */
export default getRequestConfig(async () => {
  const locale = "en";
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
