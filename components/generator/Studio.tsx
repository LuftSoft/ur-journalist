"use client";

import { useObject } from "@ai-sdk/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiKeysPanel } from "@/components/generator/ApiKeysPanel";
import { ArticleView } from "@/components/generator/ArticleView";
import { BrandVoicePanel } from "@/components/generator/BrandVoicePanel";
import { DraftList } from "@/components/generator/DraftList";
import { ExportBar } from "@/components/generator/ExportBar";
import { OutlineEditor } from "@/components/generator/OutlineEditor";
import { PublishButton } from "@/components/generator/PublishButton";
import { PublishPanel, type PublishTargetView } from "@/components/generator/PublishPanel";
import { RepurposePanel } from "@/components/generator/RepurposePanel";
import { SeoPanel } from "@/components/generator/SeoPanel";
import { StepRail, type Step } from "@/components/generator/StepRail";
import { TopicForm } from "@/components/generator/TopicForm";
import { Panel } from "@/components/ui/Panel";
import { useSession } from "@/components/auth/SessionProvider";
import type { PublishMode, PublishProvider } from "@/lib/publish/types";
import {
  DEFAULT_BRIEF,
  OutlineSchema,
  type Brief,
  type BrandVoiceProfile,
  type Outline,
  type RepurposeChannel,
  type RepurposeResult,
  type SeoMeta,
} from "@/lib/ai/schemas";
import type { ApiKey } from "@/lib/api-keys/store";
import type { BrandVoice } from "@/lib/brand-voice/store";
import { useBrandVoiceStore } from "@/lib/brand-voice/use-brand-voice-store";
import { articleTitle, missingSectionCount, replaceSection } from "@/lib/markdown";
import { newDraft, type Draft, type DocumentPublication } from "@/lib/store";
import { useDraftStore } from "@/lib/store/use-draft-store";
import { useTextStream } from "@/lib/use-text-stream";

const AUTOSAVE_DELAY_MS = 1200;

/** Surfaces the server's own error text instead of a generic status code. */
const fetchWithServerErrors: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (!response.ok) {
    const payload = (await response
      .clone()
      .json()
      .catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? `Request failed (${response.status})`);
  }
  return response;
};

function describeError(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/** Streamed objects arrive incomplete; fill the holes so the UI can render. */
function viewFromPartial(
  partial: ReturnType<typeof useObject<typeof OutlineSchema, Outline>>["object"],
): Outline | null {
  if (!partial) return null;
  return {
    title: partial.title ?? "",
    angle: partial.angle ?? "",
    sections: (partial.sections ?? [])
      .filter((section) => section != null)
      .map((section) => ({
        heading: section.heading ?? "",
        keyPoints: (section.keyPoints ?? []).filter(
          (point): point is string => typeof point === "string",
        ),
      })),
  };
}

export function Studio() {
  const [brief, setBrief] = useState<Brief>(DEFAULT_BRIEF);
  const [step, setStep] = useState<Step>("brief");
  const [outline, setOutline] = useState<Outline | null>(null);
  const [article, setArticle] = useState("");
  const [seo, setSeo] = useState<SeoMeta | null>(null);
  const [seoLoading, setSeoLoading] = useState(false);
  const [seoError, setSeoError] = useState<string | null>(null);
  const [repurposed, setRepurposed] = useState<RepurposeResult | null>(null);
  const [repurposeLoading, setRepurposeLoading] = useState(false);
  const [repurposeError, setRepurposeError] = useState<string | null>(null);
  const [regeneratingIndex, setRegeneratingIndex] = useState<number | null>(null);
  const [publications, setPublications] = useState<
    Record<string, DocumentPublication>
  >({});

  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);

  const { store, isRemote } = useDraftStore();

  const [brandVoices, setBrandVoices] = useState<BrandVoice[]>([]);
  const [activeBrandVoiceId, setActiveBrandVoiceId] = useState<string | null>(
    null,
  );
  const { store: brandVoiceStore, isRemote: brandVoiceRemote } =
    useBrandVoiceStore();

  const { user } = useSession();
  const [publishTargets, setPublishTargets] = useState<PublishTargetView[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);

  // Set whenever a draft is created or opened, which always precedes any read.
  // Not seeded with Date.now(): that would be impure work during render.
  const createdAtRef = useRef(0);

  const outlineStream = useObject({
    api: "/api/outline",
    schema: OutlineSchema,
    fetch: fetchWithServerErrors,
    onFinish: ({ object }) => {
      if (object) setOutline(object);
    },
  });

  const articleStream = useTextStream();
  const sectionStream = useTextStream();

  const busy =
    outlineStream.isLoading ||
    articleStream.isStreaming ||
    regeneratingIndex !== null;

  // A snapshot of the current draft, refreshed after every render. Lets the
  // save paths read the latest values without taking every keystroke as a
  // dependency (and without re-running their timers on each one).
  const draftSnapshotRef = useRef<Draft | null>(null);
  useEffect(() => {
    draftSnapshotRef.current = activeId
      ? {
          id: activeId,
          createdAt: createdAtRef.current,
          updatedAt: Date.now(),
          brief,
          outline,
          article,
          seo,
          publications,
        }
      : null;
  });

  const reloadDrafts = useCallback(async () => {
    try {
      setDrafts(await store.list());
      setStoreError(null);
    } catch (caught) {
      setStoreError(describeError(caught, "Could not load drafts."));
    }
  }, [store]);

  // Same load-on-identity-change shape as the drafts effect below: fires on
  // sign in/out. When signed out there's no store to list from, so it
  // resolves to empty — still through a .then, never a synchronous setState
  // in the effect body, to avoid cascading renders.
  useEffect(() => {
    let cancelled = false;
    const pending = brandVoiceStore ? brandVoiceStore.list() : Promise.resolve([]);
    pending
      .then((list) => {
        if (!cancelled) setBrandVoices(list);
      })
      .catch(() => {
        // Non-critical: the picker just shows nothing to choose from. The
        // draft store's own error banner is enough UI noise for one sign-in.
      });
    return () => {
      cancelled = true;
    };
  }, [brandVoiceStore]);

  // Publish targets have no local implementation at all — publish_targets
  // grants `authenticated` nothing (see the migration), so every read and
  // write goes through /api/publish/targets. Loads on sign in/out the same
  // way the brand-voice list does.
  useEffect(() => {
    let cancelled = false;
    const pending = user
      ? fetch("/api/publish/targets").then((response) =>
          response.ok ? response.json() : { targets: [] },
        )
      : Promise.resolve({ targets: [] });
    pending
      .then((payload: { targets?: PublishTargetView[] }) => {
        if (!cancelled) setPublishTargets(payload.targets ?? []);
      })
      .catch(() => {
        // Non-critical: the panel just shows an empty list.
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function connectPublishTarget(input: {
    provider: PublishProvider;
    name: string;
    siteUrl: string;
    username: string;
    secret: string;
  }) {
    const response = await fetch("/api/publish/targets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error ?? "Request failed.");
    setPublishTargets((current) => [payload as PublishTargetView, ...current]);
  }

  async function disconnectPublishTarget(id: string) {
    const response = await fetch(`/api/publish/targets/${id}`, { method: "DELETE" });
    if (!response.ok) throw new Error("Could not disconnect the site.");
    setPublishTargets((current) => current.filter((target) => target.id !== id));
  }

  async function reverifyPublishTarget(id: string) {
    const response = await fetch(`/api/publish/targets/${id}/verify`, {
      method: "POST",
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error ?? "Request failed.");
    setPublishTargets((current) =>
      current.map((target) =>
        target.id === id
          ? {
              ...target,
              lastVerifiedAt: payload.verified ? (payload.lastVerifiedAt ?? Date.now()) : target.lastVerifiedAt,
              lastVerifyError: payload.verified ? null : (payload.error ?? "Verification failed."),
            }
          : target,
      ),
    );
  }

  // Same shape as the publish-targets effect above, for the same reason:
  // api_keys grants `authenticated` nothing (see 0006_api_keys.sql), so
  // every read goes through /api/keys.
  useEffect(() => {
    let cancelled = false;
    const pending = user
      ? fetch("/api/keys").then((response) => (response.ok ? response.json() : { keys: [] }))
      : Promise.resolve({ keys: [] });
    pending
      .then((payload: { keys?: ApiKey[] }) => {
        if (!cancelled) setApiKeys(payload.keys ?? []);
      })
      .catch(() => {
        // Non-critical: the panel just shows an empty list.
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function createApiKey(name: string): Promise<{ secret: string }> {
    const response = await fetch("/api/keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error ?? "Request failed.");
    const { secret, ...key } = payload as ApiKey & { secret: string };
    setApiKeys((current) => [key as ApiKey, ...current]);
    return { secret };
  }

  async function revokeApiKey(id: string) {
    const response = await fetch(`/api/keys/${id}`, { method: "DELETE" });
    if (!response.ok) throw new Error("Could not revoke the key.");
    setApiKeys((current) =>
      current.map((key) => (key.id === id ? { ...key, revokedAt: Date.now() } : key)),
    );
  }

  function selectBrandVoice(voice: BrandVoice | null) {
    setActiveBrandVoiceId(voice?.id ?? null);
    setBrief((current) => ({ ...current, brandVoice: voice?.profile ?? null }));
  }

  async function extractBrandVoice(samples: string[]): Promise<BrandVoiceProfile> {
    const response = await fetch("/api/brand-voice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ samples }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error ?? "Request failed.");
    return payload as BrandVoiceProfile;
  }

  async function saveBrandVoice(voice: {
    id: string;
    name: string;
    profile: BrandVoiceProfile;
  }): Promise<void> {
    if (!brandVoiceStore) throw new Error("Sign in to save a brand voice.");
    await brandVoiceStore.save(voice);
    setBrandVoices(await brandVoiceStore.list());
  }

  async function deleteBrandVoice(id: string): Promise<void> {
    if (!brandVoiceStore) return;
    await brandVoiceStore.remove(id);
    setBrandVoices(await brandVoiceStore.list());
  }

  // Load the list whenever the store identity changes — that is, on sign in and
  // sign out. Cancellation matters here: signing out mid-fetch must not paint
  // the previous account's drafts.
  useEffect(() => {
    let cancelled = false;
    store
      .list()
      .then((list) => {
        if (cancelled) return;
        setDrafts(list);
        setStoreError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setStoreError(describeError(caught, "Could not load drafts."));
      });
    return () => {
      cancelled = true;
    };
  }, [store]);

  // Autosave, debounced, and never mid-stream — persisting a half-written
  // article on every token would hammer the database and store garbage.
  useEffect(() => {
    if (!activeId || busy) return;
    if (!outline && !article) return;

    const timer = setTimeout(() => {
      const draft = draftSnapshotRef.current;
      if (!draft) return;
      store
        .save(draft)
        .then(() => store.list())
        .then((list) => {
          setDrafts(list);
          setStoreError(null);
        })
        .catch((caught: unknown) => {
          setStoreError(describeError(caught, "Could not save the draft."));
        });
    }, AUTOSAVE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [activeId, busy, outline, article, seo, brief, publications, store]);

  // Signing in is usually something people do *because* they just wrote
  // something worth keeping. Carry the open draft into the account store rather
  // than silently leaving it behind in localStorage.
  const previousStoreRef = useRef(store);
  useEffect(() => {
    if (previousStoreRef.current === store) return;
    previousStoreRef.current = store;

    const draft = draftSnapshotRef.current;
    if (!draft || (!draft.outline && !draft.article)) return;

    store
      .save(draft)
      .then(() => store.list())
      .then((list) => setDrafts(list))
      .catch((caught: unknown) => {
        setStoreError(describeError(caught, "Could not save the draft."));
      });
  }, [store]);

  function startNewDraft(nextBrief: Brief) {
    const draft = newDraft(nextBrief);
    createdAtRef.current = draft.createdAt;
    setActiveId(draft.id);
    return draft;
  }

  function planOutline() {
    setOutline(null);
    setArticle("");
    setSeo(null);
    setSeoError(null);
    setRepurposed(null);
    setRepurposeError(null);
    setPublications({});
    startNewDraft(brief);
    setStep("outline");
    outlineStream.submit(brief);
  }

  /** Publish succeeded — record where the article now lives so a second
   * click on the same target updates that post instead of duplicating it.
   * Persists on the next autosave tick, same as every other draft field. */
  function recordPublication(
    targetId: string,
    result: { remoteId: string; url: string },
    mode: PublishMode,
  ) {
    setPublications((current) => ({
      ...current,
      [targetId]: { ...result, mode, publishedAt: Date.now() },
    }));
  }

  async function writeArticle() {
    if (!outline) return;
    setStep("article");
    setSeo(null);
    setSeoError(null);
    setRepurposed(null);
    setRepurposeError(null);
    const text = await articleStream.start({
      url: "/api/article",
      body: { brief, outline },
    });
    if (text) setArticle(text);
  }

  async function regenerateSection(index: number) {
    if (!outline) return;
    setRegeneratingIndex(index);
    const text = await sectionStream.start({
      url: "/api/section",
      body: { brief, outline, sectionIndex: index },
    });
    if (text) setArticle(replaceSection(article, index, text));
    setRegeneratingIndex(null);
    // No reset() — it would wipe `error` in the same tick it was set, so a
    // failed rewrite would show nothing at all. `start()` clears state itself.
  }

  async function generateSeo() {
    if (!article) return;
    setSeoLoading(true);
    setSeoError(null);
    try {
      const response = await fetch("/api/seo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brief, article }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error ?? "Request failed.");
      setSeo(payload as SeoMeta);
    } catch (caught) {
      setSeoError(
        caught instanceof Error ? caught.message : "Something went wrong.",
      );
    } finally {
      setSeoLoading(false);
    }
  }

  async function generateRepurpose(channels: RepurposeChannel[]) {
    if (!article) return;
    setRepurposeLoading(true);
    setRepurposeError(null);
    try {
      const response = await fetch("/api/repurpose", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brief, article, channels }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error ?? "Request failed.");
      setRepurposed(payload as RepurposeResult);
    } catch (caught) {
      setRepurposeError(
        caught instanceof Error ? caught.message : "Something went wrong.",
      );
    } finally {
      setRepurposeLoading(false);
    }
  }

  function resetWorkspace() {
    outlineStream.clear();
    articleStream.reset();
    sectionStream.reset();
    setOutline(null);
    setArticle("");
    setSeo(null);
    setSeoError(null);
    setRepurposed(null);
    setRepurposeError(null);
    setPublications({});
    setStep("brief");
  }

  function restart() {
    resetWorkspace();
    setActiveId(null);
    setActiveBrandVoiceId(null);
    setBrief(DEFAULT_BRIEF);
  }

  async function openDraft(id: string) {
    try {
      const draft = await store.get(id);
      if (!draft) return;
      resetWorkspace();
      createdAtRef.current = draft.createdAt;
      setActiveId(draft.id);
      setBrief(draft.brief);
      // Best-effort only: the draft carries the full profile it needs
      // regardless, this just decides which row (if any) shows as selected.
      setActiveBrandVoiceId(
        draft.brief.brandVoice
          ? (brandVoices.find(
              (voice) =>
                JSON.stringify(voice.profile) ===
                JSON.stringify(draft.brief.brandVoice),
            )?.id ?? null)
          : null,
      );
      setOutline(draft.outline);
      setArticle(draft.article);
      setSeo(draft.seo);
      setPublications(draft.publications);
      setStep(draft.article ? "article" : draft.outline ? "outline" : "brief");
    } catch (caught) {
      setStoreError(
        caught instanceof Error ? caught.message : "Could not open the draft.",
      );
    }
  }

  async function deleteDraft(id: string) {
    try {
      await store.remove(id);
      if (id === activeId) restart();
      await reloadDrafts();
    } catch (caught) {
      setStoreError(
        caught instanceof Error ? caught.message : "Could not delete the draft.",
      );
    }
  }

  const displayedOutline = outline ?? viewFromPartial(outlineStream.object);
  const outlineReady = outline !== null && !outlineStream.isLoading;

  const displayedArticle = articleStream.isStreaming
    ? articleStream.text
    : regeneratingIndex !== null && sectionStream.text
      ? replaceSection(article, regeneratingIndex, sectionStream.text)
      : article;

  const streamError =
    outlineStream.error?.message ?? articleStream.error ?? sectionStream.error;

  const missingSections =
    outline && article && !articleStream.isStreaming
      ? missingSectionCount(article, outline.sections.length)
      : 0;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="surface px-5 py-4">
        <StepRail step={step} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel aria-label="Article brief" title="Step 1 — the brief">
            <TopicForm
              brief={brief}
              onChange={setBrief}
              onSubmit={planOutline}
              isLoading={outlineStream.isLoading}
              disabled={articleStream.isStreaming}
            />
          </Panel>

          {streamError ? (
            <p
              role="alert"
              className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
            >
              {streamError}
            </p>
          ) : null}

          {displayedOutline && step !== "brief" ? (
            <div className="surface p-5">
              <OutlineEditor
                outline={displayedOutline}
                editable={outlineReady && !articleStream.isStreaming}
                isStreaming={outlineStream.isLoading}
                isWriting={articleStream.isStreaming}
                onChange={setOutline}
                onApprove={writeArticle}
                onRestart={restart}
              />
            </div>
          ) : null}

          {step === "article" ? (
            <SeoPanel
              seo={seo}
              isLoading={seoLoading}
              error={seoError}
              canGenerate={Boolean(article) && !articleStream.isStreaming}
              onGenerate={generateSeo}
            />
          ) : null}

          {step === "article" ? (
            <RepurposePanel
              result={repurposed}
              isLoading={repurposeLoading}
              error={repurposeError}
              canGenerate={Boolean(article) && !articleStream.isStreaming}
              onGenerate={generateRepurpose}
            />
          ) : null}

          <DraftList
            drafts={drafts}
            activeId={activeId}
            isRemote={isRemote}
            onOpen={openDraft}
            onDelete={deleteDraft}
            onNew={restart}
          />

          {/* Everything below the line is setup, not writing. Collapsed by
              default and grouped under one label: signed out, these three
              rendered as full cards whose whole content was "sign in to…",
              which put three dead boxes between the brief and the drafts on
              the page whose job is to get someone writing. */}
          <div className="mt-3 flex min-w-0 flex-col gap-2.5">
            <div className="flex items-center gap-3 px-1">
              <span className="text-[0.7rem] font-medium uppercase tracking-wider text-ink-600">
                Workspace
              </span>
              <hr className="rule flex-1" />
            </div>

            <BrandVoicePanel
              voices={brandVoices}
              activeId={activeBrandVoiceId}
              onSelect={selectBrandVoice}
              onExtract={extractBrandVoice}
              onSave={saveBrandVoice}
              onDelete={deleteBrandVoice}
              isRemote={brandVoiceRemote}
            />

            <PublishPanel
              targets={publishTargets}
              onConnect={connectPublishTarget}
              onDisconnect={disconnectPublishTarget}
              onReverify={reverifyPublishTarget}
            />

            <ApiKeysPanel
              keys={apiKeys}
              onCreate={createApiKey}
              onRevoke={revokeApiKey}
            />
          </div>

          {storeError ? (
            <p role="alert" className="text-sm text-danger">
              {storeError}
            </p>
          ) : null}
        </div>

        {/* top-20, not top-6: the navbar is `sticky top-0 h-16`, so anything
            stuck at a smaller offset slides underneath it. */}
        <div className="min-w-0 lg:sticky lg:top-20">
          {step === "article" || displayedArticle ? (
            <ArticleView
              markdown={displayedArticle}
              isStreaming={articleStream.isStreaming}
              outline={outline}
              regeneratingIndex={regeneratingIndex}
              onRegenerate={regenerateSection}
              missingSections={missingSections}
              onRewrite={writeArticle}
              toolbar={
                <>
                  <PublishButton
                    targets={publishTargets}
                    title={articleTitle(article)}
                    markdown={article}
                    publications={publications}
                    onPublished={recordPublication}
                    disabled={!article || articleStream.isStreaming}
                  />
                  <ExportBar
                    markdown={article}
                    seo={seo}
                    disabled={!article || articleStream.isStreaming}
                  />
                </>
              }
            />
          ) : (
            <EmptyPaper />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * What the article column shows before there is an article.
 *
 * A dashed empty box with a paragraph in it was the least confident thing on
 * the page — the one place the product had a chance to show what it produces
 * and instead described it. This is the same paper sheet ArticleView renders,
 * with skeleton type in it, so the column doesn't change shape when the real
 * article arrives and the promise is visible rather than written out.
 */
function EmptyPaper() {
  return (
    <div className="overflow-hidden rounded-2xl border border-paper-edge bg-paper shadow-[0_1px_2px_rgba(0,0,0,0.3),0_24px_60px_-30px_rgba(0,0,0,0.8)]">
      <div className="border-b border-paper-edge/70 bg-white/40 px-5 py-2.5">
        <p className="font-mono text-[0.7rem] uppercase tracking-wider text-paper-muted">
          Nothing written yet
        </p>
      </div>

      {/* aria-hidden on the skeleton only — not on the wrapper. A descendant
          cannot opt back in once an ancestor is hidden, so hiding the whole
          card would take the explanation below out with it. */}
      <div aria-hidden="true" className="px-6 py-9 sm:px-10">
        <div className="h-6 w-3/5 rounded bg-paper-edge" />
        <div className="mt-6 flex flex-col gap-2.5">
          {[100, 96, 88].map((width) => (
            <div
              key={width}
              className="h-3 rounded bg-paper-edge/60"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
        <div className="mt-8 h-4 w-2/5 rounded bg-paper-edge" />
        <div className="mt-4 flex flex-col gap-2.5">
          {[97, 92, 99, 74].map((width) => (
            <div
              key={width}
              className="h-3 rounded bg-paper-edge/60"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
        <div className="mt-8 h-4 w-1/3 rounded bg-paper-edge" />
        <div className="mt-4 flex flex-col gap-2.5">
          {[94, 86].map((width) => (
            <div
              key={width}
              className="h-3 rounded bg-paper-edge/60"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
      </div>

      <p className="border-t border-paper-edge/70 bg-white/40 px-6 py-4 text-center text-[0.8rem] leading-relaxed text-paper-muted sm:px-10">
        Describe a topic, approve the outline, and it gets written section by
        section — so you keep control of the shape before a single sentence is
        generated.
      </p>
    </div>
  );
}
