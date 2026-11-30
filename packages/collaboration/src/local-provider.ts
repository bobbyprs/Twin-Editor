import type { Provider, UserState } from "@lexical/yjs";
import { Awareness } from "y-protocols/awareness";
import type { Doc } from "yjs";

type Handler = (...args: never[]) => void;

/**
 * Offline provider: awareness without a network. The editor is fully
 * functional (CRDT, undo, persistence) with zero servers. Swap in a network
 * provider (y-websocket, y-webrtc, Hocuspocus, your own) when you want peers.
 */
export class LocalProvider implements Provider {
  readonly awareness: Awareness & Provider["awareness"];
  private handlers = new Map<string, Set<Handler>>();

  constructor(readonly doc: Doc) {
    this.awareness = new Awareness(doc) as Awareness & Provider["awareness"];
  }

  connect(): void {
    this.emit("status", { status: "connected" });
    this.emit("sync", true);
  }

  disconnect(): void {
    this.emit("status", { status: "disconnected" });
  }

  on(type: string, cb: Handler): void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(cb);
  }

  off(type: string, cb: Handler): void {
    this.handlers.get(type)?.delete(cb);
  }

  destroy(): void {
    this.awareness.destroy();
    this.handlers.clear();
  }

  private emit(type: string, payload: unknown): void {
    for (const cb of this.handlers.get(type) ?? []) (cb as (p: unknown) => void)(payload);
  }
}

export type { Provider, UserState };
