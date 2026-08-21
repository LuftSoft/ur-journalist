/**
 * Copy shared by the landing page and the tool.
 *
 * Kept in one module deliberately: the moment these are copy-pasted into two
 * routes, the landing starts promising something the app no longer does.
 *
 * The actual text lives in messages/en.json under "landing.steps"/"features"/
 * "personas"/"faq" (keyed by the ids below) — this module only fixes the
 * order and the stable id each item is addressed by, so a caller does
 * `STEP_IDS.map(id => t(`steps.${id}.title`))` with its own `useTranslations`/
 * `getTranslations("landing")`.
 */

export const STEP_IDS = [
  "describeItOnce",
  "approveTheOutline",
  "watchItGetWritten",
] as const;

export const FEATURE_IDS = [
  "languages",
  "outlineControl",
  "rewriteSection",
  "seoMetadata",
  "exportFormats",
  "savedDrafts",
] as const;

export const PERSONA_IDS = ["soloFounders", "agencies", "inHouseMarketers"] as const;

export const FAQ_IDS = ["whichModel", "trainingData", "canPublish", "cost", "drafts"] as const;
