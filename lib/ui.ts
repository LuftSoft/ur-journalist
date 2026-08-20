/**
 * Form field classes, shared by every form in the studio.
 *
 * These were four near-identical copies — TopicForm, BrandVoicePanel,
 * PublishPanel and ApiKeysPanel each declared their own INPUT_CLASS /
 * SELECT_CLASS / LABEL_CLASS, and they had already drifted (py-2 vs py-2.5,
 * two different focus treatments). The visual half now lives in globals.css
 * as `.field` / `.select-field`; what's left here is only the per-use sizing,
 * which is the part that genuinely varies.
 */
export const INPUT_CLASS = "field px-3 py-2.5";

export const SELECT_CLASS = "field select-field h-10 px-3";

export const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-400";
