import type { Brief, Outline } from "@/lib/ai/schemas";

export type JobStatus = "queued" | "processing" | "completed" | "failed";

/** What GET /v1/jobs/:id returns once status is "completed". */
export type JobResult = {
  markdown: string;
  title: string;
  wordCount: number;
  readingTimeMinutes: number;
};

/** Same { code, message } shape apiKeyGuard's own errors use — one error shape across the whole public API. */
export type JobError = {
  code: string;
  message: string;
};

/** Safe to send to an API caller — no brief/outline (the caller already has those, it sent them) and no internal columns like key_id. */
export type Job = {
  id: string;
  status: JobStatus;
  result: JobResult | null;
  error: JobError | null;
  createdAt: number;
  updatedAt: number;
};

export type JobRow = {
  id: string;
  user_id: string;
  key_id: string;
  type: "article";
  status: JobStatus;
  brief: Brief;
  outline: Outline;
  result: JobResult | null;
  error: JobError | null;
  callback_url: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
};
