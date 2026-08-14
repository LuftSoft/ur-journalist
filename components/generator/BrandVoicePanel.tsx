"use client";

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

const SENTENCE_LABEL: Record<SentenceLength, string> = {
  short: "Mostly short",
  medium: "Medium",
  long: "Mostly long",
};

const PERSON_LABEL: Record<VoicePerson, string> = {
  "first-singular": "I / me",
  "first-plural": "We / us",
  second: "You",
  third: "They / it",
};

const FORMALITY_LABEL: Record<number, string> = {
  1: "1 — very casual",
  2: "2 — casual",
  3: "3 — neutral",
  4: "4 — formal",
  5: "5 — very formal",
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

const INPUT_CLASS =
  "w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm " +
  "text-ink-200 placeholder:text-ink-400 transition-colors hover:border-ink-600 " +
  "focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent/40";

const SELECT_CLASS =
  "h-10 w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 text-sm " +
  "text-ink-200 transition-colors hover:border-ink-600 focus-visible:border-accent " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-400";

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
  const ids = useId();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <label htmlFor={`${ids}-name`} className={LABEL_CLASS}>
          Name this voice
        </label>
        <input
          id={`${ids}-name`}
          type="text"
          maxLength={80}
          className={INPUT_CLASS}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="Company blog, personal newsletter…"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${ids}-sentence`} className={LABEL_CLASS}>
            Sentence length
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
                {SENTENCE_LABEL[value]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${ids}-person`} className={LABEL_CLASS}>
            Point of view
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
                {PERSON_LABEL[value]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${ids}-formality`} className={LABEL_CLASS}>
          Formality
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
              {FORMALITY_LABEL[value]}
            </option>
          ))}
        </select>
      </div>

      <TagInput
        label="Vocabulary"
        hint="words they actually use, comma separated"
        values={profile.vocabulary}
        onChange={(vocabulary) => onProfileChange({ ...profile, vocabulary })}
        max={15}
        maxLen={40}
      />

      <TagInput
        label="Banned words"
        hint="terms they never use, comma separated"
        values={profile.bannedWords}
        onChange={(bannedWords) => onProfileChange({ ...profile, bannedWords })}
        max={15}
        maxLen={40}
      />

      <LineListInput
        label="Structural habits"
        hint="one per line, up to 8"
        values={profile.structuralHabits}
        onChange={(structuralHabits) =>
          onProfileChange({ ...profile, structuralHabits })
        }
        max={8}
        maxLen={140}
      />

      <LineListInput
        label="Example openings"
        hint="one per line, up to 3"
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
          {saving ? "Saving…" : "Save voice"}
        </Button>
        <Button variant="secondary" size="sm" disabled={saving} onClick={onCancel}>
          Cancel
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
  const ready = samples.filter((s) => s.trim().length >= MIN_SAMPLE_CHARS).length;
  const canExtract = ready >= MIN_SAMPLES && !extracting;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-400">
        Paste {MIN_SAMPLES}–{MAX_SAMPLES} pieces of existing writing — from a
        blog, a newsletter, anywhere — and the model extracts a style profile
        from them. Each sample needs at least {MIN_SAMPLE_CHARS} characters.
      </p>

      {samples.map((sample, index) => (
        <div key={index}>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-ink-400">
              Sample {index + 1}
            </span>
            {samples.length > MIN_SAMPLES ? (
              <button
                type="button"
                className="text-xs text-ink-500 hover:text-danger"
                onClick={() => onChange(samples.filter((_, i) => i !== index))}
              >
                Remove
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
            placeholder="Paste a full post or a long excerpt…"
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
          + Add another sample ({samples.length}/{MAX_SAMPLES})
        </Button>
      ) : null}

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="flex gap-2">
        <Button size="sm" disabled={!canExtract} onClick={onExtract}>
          {extracting ? "Reading the samples…" : "Extract style"}
        </Button>
        <Button variant="secondary" size="sm" disabled={extracting} onClick={onCancel}>
          Cancel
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
      setExtractError(describeError(caught, "Could not extract a style profile."));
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
      setSaveError(describeError(caught, "Could not save the voice."));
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
    <section
      aria-label="Brand voice"
      className="rounded-2xl border border-ink-800 bg-ink-900/60 p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-accent">
          Brand voice
        </h2>
        {mode === "list" && isRemote ? (
          <Button variant="secondary" size="sm" onClick={startNew}>
            + New
          </Button>
        ) : null}
      </div>

      {!authAvailable ? (
        <p className="mt-2 text-sm text-ink-400">
          Not available on this deployment.
        </p>
      ) : !isRemote ? (
        <p className="mt-2 text-sm text-ink-400">
          Sign in to extract a style profile from your own writing and reuse
          it across articles.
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
            Applies to the outline, article, section rewrites and SEO copy.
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
                None — default house style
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
                  Edit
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
              No saved voices yet. &ldquo;+ New&rdquo; extracts one from your writing.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
