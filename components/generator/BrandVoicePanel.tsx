"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import {
  SENTENCE_LENGTHS,
  VOICE_PERSONS,
  type BrandVoiceProfile,
  type SentenceLength,
  type VoicePerson,
} from "@/lib/ai/schemas";
import type { BrandVoice } from "@/lib/brand-voice/store";
import { cn } from "@/lib/cn";
import { INPUT_CLASS, LABEL_CLASS, SELECT_CLASS } from "@/lib/ui";
import { CollapsiblePanel } from "@/components/ui/Panel";

// Message-key suffixes for the "studio.brandVoicePanel.sentenceLabel"/
// "personLabel" namespaces — the schema's own union values aren't valid
// dotted message-key segments (e.g. "first-singular").
const SENTENCE_LABEL_KEY: Record<SentenceLength, string> = {
  short: "short",
  medium: "medium",
  long: "long",
};

const PERSON_LABEL_KEY: Record<VoicePerson, string> = {
  "first-singular": "firstSingular",
  "first-plural": "firstPlural",
  second: "second",
  third: "third",
};

const MIN_SAMPLES = 3;
const MAX_SAMPLES = 5;
const MIN_SAMPLE_CHARS = 50;

const EMPTY_PROFILE: BrandVoiceProfile = {
  averageSentenceLength: "medium",
  person: "second",
  formality: 3,
  vocabulary: [],
  bannedWords: [],
  structuralHabits: [],
  exampleOpenings: [],
};

function parseTags(raw: string, max: number, maxLen: number): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().slice(0, maxLen);
    if (trimmed) seen.add(trimmed);
    if (seen.size >= max) break;
  }
  return [...seen];
}

function parseLines(raw: string, max: number, maxLen: number): string[] {
  return raw
    .split("\n")
    .map((line) => line.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, max);
}

function describeError(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

function TagInput({
  label,
  hint,
  values,
  onChange,
  max,
  maxLen,
}: {
  label: string;
  hint: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  maxLen: number;
}) {
  const [text, setText] = useState(values.join(", "));
  return (
    <div>
      <label className={LABEL_CLASS}>
        {label} <span className="normal-case text-ink-600">— {hint}</span>
      </label>
      <input
        type="text"
        className={INPUT_CLASS}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange(parseTags(event.target.value, max, maxLen));
        }}
      />
      {values.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {values.map((value) => (
            <li
              key={value}
              className="rounded-full border border-ink-700 bg-ink-850 px-2.5 py-0.5 text-xs text-ink-300"
            >
              {value}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function LineListInput({
  label,
  hint,
  values,
  onChange,
  max,
  maxLen,
  rows = 3,
}: {
  label: string;
  hint: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  maxLen: number;
  rows?: number;
}) {
  const [text, setText] = useState(values.join("\n"));
  return (
    <div>
      <label className={LABEL_CLASS}>
        {label} <span className="normal-case text-ink-600">— {hint}</span>
      </label>
      <textarea
        rows={rows}
        className={cn(INPUT_CLASS, "resize-none leading-relaxed")}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange(parseLines(event.target.value, max, maxLen));
        }}
      />
    </div>
  );
}

function ProfileEditor({
  name,
  onNameChange,
  profile,
  onProfileChange,
  onSave,
  onCancel,
  saving,
  error,
}: {
  name: string;
  onNameChange: (name: string) => void;
  profile: BrandVoiceProfile;
  onProfileChange: (profile: BrandVoiceProfile) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}) {
  const t = useTranslations("studio.brandVoicePanel");
  const tCommon = useTranslations("common");
  const ids = useId();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <label htmlFor={`${ids}-name`} className={LABEL_CLASS}>
          {t("nameThisVoice")}
        </label>
        <input
          id={`${ids}-name`}
          type="text"
          maxLength={80}
          className={INPUT_CLASS}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder={t("namePlaceholder")}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${ids}-sentence`} className={LABEL_CLASS}>
            {t("sentenceLength")}
          </label>
          <select
            id={`${ids}-sentence`}
            className={SELECT_CLASS}
            value={profile.averageSentenceLength}
            onChange={(event) =>
              onProfileChange({
                ...profile,
                averageSentenceLength: event.target.value as SentenceLength,
              })
            }
          >
            {SENTENCE_LENGTHS.map((value) => (
              <option key={value} value={value}>
                {t(`sentenceLabel.${SENTENCE_LABEL_KEY[value]}`)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${ids}-person`} className={LABEL_CLASS}>
            {t("pointOfView")}
          </label>
          <select
            id={`${ids}-person`}
            className={SELECT_CLASS}
            value={profile.person}
            onChange={(event) =>
              onProfileChange({ ...profile, person: event.target.value as VoicePerson })
            }
          >
            {VOICE_PERSONS.map((value) => (
              <option key={value} value={value}>
                {t(`personLabel.${PERSON_LABEL_KEY[value]}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${ids}-formality`} className={LABEL_CLASS}>
          {t("formality")}
        </label>
        <select
          id={`${ids}-formality`}
          className={SELECT_CLASS}
          value={profile.formality}
          onChange={(event) =>
            onProfileChange({ ...profile, formality: Number(event.target.value) })
          }
        >
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {t(`formalityLabel.${value}`)}
            </option>
          ))}
        </select>
      </div>

      <TagInput
        label={t("vocabularyLabel")}
        hint={t("vocabularyHint")}
        values={profile.vocabulary}
        onChange={(vocabulary) => onProfileChange({ ...profile, vocabulary })}
        max={15}
        maxLen={40}
      />

      <TagInput
        label={t("bannedWordsLabel")}
        hint={t("bannedWordsHint")}
        values={profile.bannedWords}
        onChange={(bannedWords) => onProfileChange({ ...profile, bannedWords })}
        max={15}
        maxLen={40}
      />

      <LineListInput
        label={t("structuralHabitsLabel")}
        hint={t("structuralHabitsHint")}
        values={profile.structuralHabits}
        onChange={(structuralHabits) =>
          onProfileChange({ ...profile, structuralHabits })
        }
        max={8}
        maxLen={140}
      />

      <LineListInput
        label={t("exampleOpeningsLabel")}
        hint={t("exampleOpeningsHint")}
        values={profile.exampleOpenings}
        onChange={(exampleOpenings) =>
          onProfileChange({ ...profile, exampleOpenings })
        }
        max={3}
        maxLen={240}
      />

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={saving || name.trim().length === 0}
          onClick={onSave}
        >
          {saving ? t("saving") : t("saveVoice")}
        </Button>
        <Button variant="secondary" size="sm" disabled={saving} onClick={onCancel}>
          {tCommon("cancel")}
        </Button>
      </div>
    </div>
  );
}

function SampleEditor({
  samples,
  onChange,
  onExtract,
  onCancel,
  extracting,
  error,
}: {
  samples: string[];
  onChange: (samples: string[]) => void;
  onExtract: () => void;
  onCancel: () => void;
  extracting: boolean;
  error: string | null;
}) {
  const t = useTranslations("studio.brandVoicePanel");
  const tCommon = useTranslations("common");
  const ready = samples.filter((s) => s.trim().length >= MIN_SAMPLE_CHARS).length;
  const canExtract = ready >= MIN_SAMPLES && !extracting;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-400">
        {t("pasteSamples", {
          min: MIN_SAMPLES,
          max: MAX_SAMPLES,
          minChars: MIN_SAMPLE_CHARS,
        })}
      </p>

      {samples.map((sample, index) => (
        <div key={index}>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-ink-400">
              {t("sampleLabel", { n: index + 1 })}
            </span>
            {samples.length > MIN_SAMPLES ? (
              <button
                type="button"
                className="text-xs text-ink-500 hover:text-danger"
                onClick={() => onChange(samples.filter((_, i) => i !== index))}
              >
                {t("remove")}
              </button>
            ) : null}
          </div>
          <textarea
            rows={5}
            maxLength={6000}
            className={cn(INPUT_CLASS, "resize-y leading-relaxed")}
            value={sample}
            onChange={(event) => {
              const next = [...samples];
              next[index] = event.target.value;
              onChange(next);
            }}
            placeholder={t("samplePlaceholder")}
          />
        </div>
      ))}

      {samples.length < MAX_SAMPLES ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => onChange([...samples, ""])}
        >
          {t("addAnotherSample", { count: samples.length, max: MAX_SAMPLES })}
        </Button>
      ) : null}

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="flex gap-2">
        <Button size="sm" disabled={!canExtract} onClick={onExtract}>
          {extracting ? t("readingSamples") : t("extractStyle")}
        </Button>
        <Button variant="secondary" size="sm" disabled={extracting} onClick={onCancel}>
          {tCommon("cancel")}
        </Button>
      </div>
    </div>
  );
}

export function BrandVoicePanel({
  voices,
  activeId,
  onSelect,
  onExtract,
  onSave,
  onDelete,
  isRemote,
}: {
  voices: BrandVoice[];
  activeId: string | null;
  onSelect: (voice: BrandVoice | null) => void;
  onExtract: (samples: string[]) => Promise<BrandVoiceProfile>;
  onSave: (voice: { id: string; name: string; profile: BrandVoiceProfile }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  isRemote: boolean;
}) {
  const t = useTranslations("studio.brandVoicePanel");
  const tCommon = useTranslations("common");
  const { enabled: authAvailable } = useSession();

  const [mode, setMode] = useState<"list" | "samples" | "editor">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [samples, setSamples] = useState<string[]>(["", "", ""]);
  const [name, setName] = useState("");
  const [profile, setProfile] = useState<BrandVoiceProfile>(EMPTY_PROFILE);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function startNew() {
    setEditingId(null);
    setSamples(["", "", ""]);
    setExtractError(null);
    setMode("samples");
  }

  function startEdit(voice: BrandVoice) {
    setEditingId(voice.id);
    setName(voice.name);
    setProfile(voice.profile);
    setSaveError(null);
    setMode("editor");
  }

  function backToList() {
    setMode("list");
    setExtractError(null);
    setSaveError(null);
  }

  async function handleExtract() {
    setExtracting(true);
    setExtractError(null);
    try {
      const ready = samples.map((s) => s.trim()).filter((s) => s.length >= MIN_SAMPLE_CHARS);
      const extracted = await onExtract(ready);
      setProfile(extracted);
      setName("");
      setMode("editor");
    } catch (caught) {
      setExtractError(describeError(caught, t("couldNotExtract")));
    } finally {
      setExtracting(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const id = editingId ?? crypto.randomUUID();
      await onSave({ id, name: name.trim(), profile });
      onSelect({ id, name: name.trim(), profile, createdAt: Date.now(), updatedAt: Date.now() });
      backToList();
    } catch (caught) {
      setSaveError(describeError(caught, t("couldNotSave")));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await onDelete(id);
      if (id === activeId) onSelect(null);
    } catch {
      // The list simply won't shrink; the caller's own error state (if any)
      // is already surfaced elsewhere. Nothing useful to add here.
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <CollapsiblePanel
      aria-label={t("title")}
      title={t("title")}
      summary={
        !authAvailable
          ? tCommon("unavailableHere")
          : !isRemote
            ? tCommon("signInToUse")
            : voices.length > 0
              ? t("savedCount", { count: voices.length })
              : t("summaryDefault")
      }
      action={
        mode === "list" && isRemote ? (
          <Button variant="secondary" size="sm" onClick={startNew}>
            {t("newButton")}
          </Button>
        ) : null
      }
    >

      {!authAvailable ? (
        <p className="mt-2 text-sm text-ink-400">
          {t("notAvailable")}
        </p>
      ) : !isRemote ? (
        <p className="mt-2 text-sm text-ink-400">
          {t("signInPrompt")}
        </p>
      ) : mode === "samples" ? (
        <div className="mt-3">
          <SampleEditor
            samples={samples}
            onChange={setSamples}
            onExtract={handleExtract}
            onCancel={backToList}
            extracting={extracting}
            error={extractError}
          />
        </div>
      ) : mode === "editor" ? (
        <div className="mt-3">
          <ProfileEditor
            name={name}
            onNameChange={setName}
            profile={profile}
            onProfileChange={setProfile}
            onSave={handleSave}
            onCancel={backToList}
            saving={saving}
            error={saveError}
          />
        </div>
      ) : (
        <div className="mt-3">
          <p className="mb-2 text-[0.7rem] text-ink-600">
            {t("appliesTo")}
          </p>
          <ul className="flex flex-col gap-0.5">
            <li>
              <button
                type="button"
                onClick={() => onSelect(null)}
                className={cn(
                  "w-full rounded-lg border px-2.5 py-2 text-left text-sm transition-colors",
                  activeId === null
                    ? "border-accent-dim bg-ink-850 text-ink-200"
                    : "border-transparent text-ink-400 hover:border-ink-700 hover:bg-ink-850",
                )}
              >
                {t("noneDefault")}
              </button>
            </li>
            {voices.map((voice) => (
              <li
                key={voice.id}
                className={cn(
                  "group flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors",
                  activeId === voice.id
                    ? "border-accent-dim bg-ink-850"
                    : "border-transparent hover:border-ink-700 hover:bg-ink-850",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(voice)}
                  className="min-w-0 flex-1 truncate text-left text-sm text-ink-200"
                >
                  {voice.name}
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                  onClick={() => startEdit(voice)}
                >
                  {t("edit")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={deletingId === voice.id}
                  className="shrink-0 opacity-0 transition-opacity hover:not-disabled:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  onClick={() => handleDelete(voice.id)}
                >
                  ✕
                </Button>
              </li>
            ))}
          </ul>
          {voices.length === 0 ? (
            <p className="mt-2 text-sm text-ink-400">
              {t("noSavedVoices")}
            </p>
          ) : null}
        </div>
      )}
    </CollapsiblePanel>
  );
}
