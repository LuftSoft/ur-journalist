export * from "./types";
export { encryptSecret, decryptSecret } from "./crypto";
export { createPublishTargetStore } from "./store";
export type { PublishTarget, PublishTargetStore } from "./store";
export { registerPublisher, getPublisher } from "./registry";
export { requirePublishUser } from "./route-auth";
export {
  CreatePublishTargetSchema,
  type CreatePublishTargetInput,
  PublishDraftRequestSchema,
  type PublishDraftRequestInput,
} from "./schemas";
export { markdownToGutenberg } from "./gutenberg";

// Side-effect imports: register each connector with the registry above.
// Nothing else in the codebase needs to change when a new one is added.
import "./wordpress";
import "./ghost";
