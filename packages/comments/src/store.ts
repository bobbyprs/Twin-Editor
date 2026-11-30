import { Emitter } from "@nemotron/core";
import type { Doc, Map as YMap } from "yjs";

export interface CommentAuthor {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface Comment {
  id: string;
  author: CommentAuthor;
  /** Plain text. Rendered with textContent, never as HTML. */
  body: string;
  createdAt: number;
  editedAt?: number;
}

export interface Suggestion {
  /** Text the suggestion replaces (as anchored when proposed). */
  original: string;
  replacement: string;
  status: "open" | "accepted" | "rejected";
}

export interface CommentThread {
  id: string;
  /** Snapshot of the anchored text, shown when the anchor was deleted. */
  quote: string;
  createdAt: number;
  resolved: boolean;
  comments: Comment[];
  suggestion?: Suggestion;
}

/**
 * Storage for threads. Anchors (which text a thread covers) live in the
 * document as marks; thread *content* lives here, so it can be stored,
 * permissioned and audited separately from the document.
 */
export interface CommentStore {
  list(): CommentThread[];
  get(id: string): CommentThread | undefined;
  upsert(thread: CommentThread): void;
  remove(id: string): void;
  subscribe(fn: () => void): () => void;
}

export function memoryCommentStore(initial: CommentThread[] = []): CommentStore {
  const threads = new Map(initial.map((t) => [t.id, t]));
  const emitter = new Emitter<{ change: undefined }>();
  return {
    list: () => [...threads.values()].sort((a, b) => a.createdAt - b.createdAt),
    get: (id) => threads.get(id),
    upsert(thread) {
      threads.set(thread.id, structuredClone(thread));
      emitter.emit("change", undefined);
    },
    remove(id) {
      threads.delete(id);
      emitter.emit("change", undefined);
    },
    subscribe: (fn) => emitter.on("change", fn),
  };
}

/** Real-time comments: stores threads in a Y.Map of the collaboration doc. */
export function yjsCommentStore(doc: Doc, mapName = "comments"): CommentStore {
  const map = doc.getMap(mapName) as YMap<CommentThread>;
  return {
    list: () => [...map.values()].sort((a, b) => a.createdAt - b.createdAt),
    get: (id) => map.get(id),
    upsert: (thread) => map.set(thread.id, structuredClone(thread)),
    remove: (id) => map.delete(id),
    subscribe(fn) {
      const handler = () => fn();
      map.observe(handler);
      return () => map.unobserve(handler);
    },
  };
}
