import type { Provider } from "@lexical/yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { applyUpdate, type Doc, encodeStateAsUpdate, encodeStateVector } from "yjs";

type Handler = (...args: never[]) => void;
type Message =
  | { t: "update"; u: Uint8Array }
  | { t: "sv"; sv: Uint8Array; from: number }
  | { t: "diff"; u: Uint8Array; to: number }
  | { t: "awareness"; u: Uint8Array };

/**
 * Same-device collaboration across tabs/windows via BroadcastChannel.
 * No server, works offline; combine with IndexedDB persistence for a
 * local-first multi-tab experience. Same Provider contract as y-websocket.
 */
export class BroadcastChannelProvider implements Provider {
  readonly awareness: Awareness & Provider["awareness"];
  private channel: BroadcastChannel | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private readonly origin = Symbol("broadcast");

  constructor(
    readonly doc: Doc,
    readonly room: string,
  ) {
    this.awareness = new Awareness(doc) as Awareness & Provider["awareness"];
    doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
  }

  connect(): void {
    if (this.channel) return;
    this.channel = new BroadcastChannel(`editor-collab:${this.room}`);
    this.channel.onmessage = (e: MessageEvent<Message>) => this.onMessage(e.data);
    this.emit("status", { status: "connected" });
    // Ask peers for what we are missing, then announce ourselves.
    this.post({ t: "sv", sv: encodeStateVector(this.doc), from: this.doc.clientID });
    this.post({ t: "awareness", u: encodeAwarenessUpdate(this.awareness, [this.doc.clientID]) });
    this.emit("sync", true);
  }

  disconnect(): void {
    if (!this.channel) return;
    removeAwarenessStates(this.awareness, [this.doc.clientID], "disconnect");
    this.channel.close();
    this.channel = null;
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
    this.disconnect();
    this.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    this.awareness.destroy();
  }

  private onMessage(msg: Message): void {
    switch (msg.t) {
      case "update":
        applyUpdate(this.doc, msg.u, this.origin);
        break;
      case "sv":
        this.post({ t: "diff", u: encodeStateAsUpdate(this.doc, msg.sv), to: msg.from });
        break;
      case "diff":
        if (msg.to === this.doc.clientID) applyUpdate(this.doc, msg.u, this.origin);
        break;
      case "awareness":
        applyAwarenessUpdate(this.awareness, msg.u, this.origin);
        break;
    }
  }

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin !== this.origin) this.post({ t: "update", u: update });
  };

  private onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin === this.origin) return;
    this.post({ t: "awareness", u: encodeAwarenessUpdate(this.awareness, [...added, ...updated, ...removed]) });
  };

  private post(msg: Message): void {
    this.channel?.postMessage(msg);
  }

  private emit(type: string, payload: unknown): void {
    for (const cb of this.handlers.get(type) ?? []) (cb as (p: unknown) => void)(payload);
  }
}
