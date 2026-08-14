import type { Publisher, PublishProvider } from "./types";

/**
 * Registry, not a switch statement scattered across routes — same shape as
 * `MODELS` in lib/ai/provider.ts. Split out of index.ts so a connector module
 * (wordpress.ts, ghost.ts) can import `registerPublisher` and call it at its
 * own top level without a circular import through the barrel file.
 */
const registry = new Map<PublishProvider, Publisher>();

export function registerPublisher(publisher: Publisher): void {
  registry.set(publisher.id, publisher);
}

export function getPublisher(id: PublishProvider): Publisher | null {
  return registry.get(id) ?? null;
}
