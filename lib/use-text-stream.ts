"use client";

import { useCallback, useRef, useState } from "react";

type StartOptions = {
  url: string;
  body: unknown;
};

/**
 * Reads a plain text stream from a route handler.
 *
 * useObject earns its keep for the outline, where partial-JSON parsing is
 * genuinely hard. For prose there is nothing to parse, so a raw reader avoids
 * a hook whose stream protocol has to be kept in sync with the server.
 */
export function useTextStream() {
  const [text, setText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setIsStreaming(false);
  }, []);

  const reset = useCallback(() => {
    setText("");
    setError(null);
  }, []);

  const start = useCallback(
    async ({ url, body }: StartOptions): Promise<string | null> => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      setError(null);
      setText("");
      setIsStreaming(true);

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(payload?.error ?? `Request failed (${response.status})`);
        }

        const reader = response.body
          .pipeThrough(new TextDecoderStream())
          .getReader();

        let accumulated = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          accumulated += value;
          setText(accumulated);
        }
        return accumulated;
      } catch (caught) {
        // An abort is a user action, not an error worth surfacing.
        if (caught instanceof Error && caught.name === "AbortError") return null;
        setError(
          caught instanceof Error ? caught.message : "Something went wrong.",
        );
        return null;
      } finally {
        setIsStreaming(false);
        controllerRef.current = null;
      }
    },
    [],
  );

  return { text, isStreaming, error, start, stop, reset, setText };
}
