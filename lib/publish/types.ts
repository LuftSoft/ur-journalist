export const PUBLISH_PROVIDERS = ["wordpress", "ghost"] as const;
export type PublishProvider = (typeof PUBLISH_PROVIDERS)[number];

/**
 * Decrypted, in-memory only. Produced by `PublishTargetStore.getCredentials`
 * for the duration of one publish/verify call and never serialized back to
 * storage or returned to the client — see lib/publish/store.ts.
 */
export type Credentials = {
  provider: PublishProvider;
  siteUrl: string;
  /** WordPress: the application-password username. Unused by Ghost. */
  username: string;
  /** WordPress: the application password. Ghost: the admin API key. */
  secret: string;
};

export type PublishMode = "draft" | "publish";

/**
 * Deliberately not the full `Draft` from lib/store — a connector only ever
 * needs a title and the article body. Coupling this to the draft's storage
 * shape (id, brief, seo, ...) would be premature: nothing here has needed
 * any of those fields, and republish tracking (Task 4 in
 * docs/growth-directions.md) is its own, not-yet-built piece of work.
 */
export type PublishArticle = {
  title: string;
  markdown: string;
};

export type PublishInput = {
  article: PublishArticle;
  credentials: Credentials;
  mode: PublishMode;
  /** Present on republish — turns the call into an update instead of a create. */
  remoteId?: string;
};

export type PublishResult = {
  remoteId: string;
  url: string;
};

export type VerifyResult = { ok: true } | { ok: false; reason: string };

/**
 * The publish seam. Same shape as `DraftStore`: one interface, one
 * implementation per CMS, nothing outside `lib/publish/` names a provider.
 *
 * `verify()` is not optional politeness — credentials are entered once and
 * used later, so discovering they're wrong has to happen at connect time, not
 * at publish time after the article is already written.
 */
export interface Publisher {
  id: PublishProvider;
  publish(input: PublishInput): Promise<PublishResult>;
  verify(credentials: Credentials): Promise<VerifyResult>;
}
