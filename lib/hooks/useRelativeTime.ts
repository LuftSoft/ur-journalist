"use client";

import { useFormatter } from "next-intl";

/**
 * Was four near-identical hand-rolled `timeAgo`/`relativeTime` functions
 * (PublishButton.tsx, PublishPanel.tsx, ApiKeysPanel.tsx, DraftList.tsx),
 * each picking its own unit ("m ago"/"h ago"/"d ago") by hand. next-intl's
 * formatter already does locale-correct relative time (and will keep doing
 * so once a second locale exists, with zero changes here).
 */
export function useRelativeTime() {
  const format = useFormatter();
  return (ms: number) => format.relativeTime(ms, Date.now());
}
