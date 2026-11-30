import {
  type Binding,
  CONNECTED_COMMAND,
  createBinding,
  createUndoManager,
  initLocalState,
  type Provider,
  setLocalStateFocus,
  syncCursorPositions,
  syncLexicalUpdateToYjs,
  syncYjsChangesToLexical,
} from "@lexical/yjs";
import { definePlugin, type EditorInstance, type EditorPlugin, Emitter } from "@nemotron/core";
import {
  $createParagraphNode,
  $getRoot,
  BLUR_COMMAND,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_EDITOR,
  COMMAND_PRIORITY_LOW,
  FOCUS_COMMAND,
  mergeRegister,
  REDO_COMMAND,
  SKIP_COLLAB_TAG,
  UNDO_COMMAND,
} from "lexical";
import { Doc, type Transaction, UndoManager, type YEvent } from "yjs";
import { LocalProvider } from "./local-provider";
import { memoryVersionStore, type Version, type VersionStore } from "./versions";

export interface CollaborationUser {
  name: string;
  /** Cursor/selection colour. Pick one with enough contrast on your theme. */
  color: string;
  /** Free-form presence data (avatar URL, id, role…). Public to all peers. */
  data?: Record<string, unknown>;
}

export interface Peer {
  clientId: number;
  name: string;
  color: string;
  focusing: boolean;
  data: Record<string, unknown>;
  isLocal: boolean;
}

export type ConnectionStatus = "offline" | "connecting" | "connected" | "disconnected";

export interface CollaborationOptions {
  /** Unique document id (room name). */
  id: string;
  user: CollaborationUser;
  /** Bring your own Y.Doc (e.g. shared with other app state). */
  doc?: Doc;
  /**
   * Network transport factory. Omit for offline-only.
   *   (doc, id) => new WebsocketProvider("wss://collab.example.com", id, doc, { connect: false })
   */
  provider?: (doc: Doc, id: string) => Provider;
  /** Persist the CRDT locally (IndexedDB) so offline edits survive reloads. Default true in browsers. */
  persistence?: boolean;
  /** Seed an empty document (only the first client to sync does this). */
  bootstrap?: boolean;
  versions?: VersionStore;
  /** Element to host remote cursors. Defaults to the editor root's parent. */
  cursorsContainer?: () => HTMLElement | null;
}

export interface CollaborationSession {
  plugin: EditorPlugin;
  doc: Doc;
  provider: Provider;
  connect(): void;
  disconnect(): void;
  status(): ConnectionStatus;
  peers(): Peer[];
  onPeers(fn: (peers: Peer[]) => void): () => void;
  onStatus(fn: (status: ConnectionStatus) => void): () => void;
  /** Version history. */
  saveVersion(label?: string): Promise<Version>;
  listVersions(): Promise<Array<Omit<Version, "document">>>;
  restoreVersion(versionId: string): Promise<boolean>;
  /** Resolves once local persistence has loaded (or immediately if disabled). */
  whenLoaded: Promise<void>;
  destroy(): void;
}

/** Recommended editor options while collaborating: Yjs owns undo/redo. */
export const collaborativeEditorOptions = { features: { history: false } } as const;

export function createCollaboration(options: CollaborationOptions): CollaborationSession {
  const doc = options.doc ?? new Doc();
  const docMap = new Map<string, Doc>([[options.id, doc]]);
  const provider = options.provider ? options.provider(doc, options.id) : new LocalProvider(doc);
  const versions = options.versions ?? memoryVersionStore();
  const emitter = new Emitter<{ peers: Peer[]; status: ConnectionStatus }>();
  let status: ConnectionStatus = options.provider ? "disconnected" : "offline";
  let editorRef: EditorInstance | null = null;
  let persistence: { destroy(): void } | null = null;

  let resolveLoaded!: () => void;
  const whenLoaded = new Promise<void>((r) => (resolveLoaded = r));
  const wantPersistence = options.persistence ?? typeof indexedDB !== "undefined";
  if (wantPersistence && typeof indexedDB !== "undefined") {
    void import("y-indexeddb").then(({ IndexeddbPersistence }) => {
      const p = new IndexeddbPersistence(`editor:${options.id}`, doc);
      persistence = p;
      void p.whenSynced.then(() => resolveLoaded());
    });
  } else {
    resolveLoaded();
  }

  const setStatus = (s: ConnectionStatus) => {
    status = s;
    emitter.emit("status", s);
  };

  const peers = (): Peer[] => {
    const local = provider.awareness.getLocalState();
    const out: Peer[] = [];
    for (const [clientId, state] of provider.awareness.getStates()) {
      if (!state || typeof state.name !== "string") continue;
      out.push({
        clientId,
        name: state.name,
        color: state.color,
        focusing: !!state.focusing,
        data: (state.awarenessData as Record<string, unknown>) ?? {},
        isLocal: state === local,
      });
    }
    return out;
  };

  const plugin = definePlugin({
    name: "@nemotron/collaboration",
    setup(ctx) {
      const editor = ctx.lexical;
      editorRef = ctx.editor;
      // The CRDT is the source of truth: drop the builder's default empty
      // paragraph locally so it never syncs as a duplicate block.
      editor.update(() => $getRoot().clear(), { tag: SKIP_COLLAB_TAG, discrete: true });
      const binding: Binding = createBinding(editor, provider, options.id, doc, docMap);
      const sharedRoot = binding.root.getSharedType();
      const undoManager: UndoManager = createUndoManager(binding, sharedRoot);
      const { name, color, data = {} } = options.user;

      const onYjsChange = (events: Array<YEvent<never>>, transaction: Transaction) => {
        if (transaction.origin === binding) return;
        syncYjsChangesToLexical(
          binding,
          provider,
          events as never,
          transaction.origin instanceof UndoManager,
          syncCursorPositions,
        );
      };
      sharedRoot.observeDeep(onYjsChange as never);

      const onAwareness = () => {
        if (editor.getRootElement()) syncCursorPositions(binding, provider);
        emitter.emit("peers", peers());
      };
      provider.awareness.on("update", onAwareness);

      let bootstrapped = false;
      const onSync = (isSynced: boolean) => {
        if (!isSynced || bootstrapped) return;
        bootstrapped = true;
        if (options.bootstrap !== false && sharedRoot.length === 0) {
          editor.update(() => {
            const root = $getRoot();
            if (root.isEmpty()) root.append($createParagraphNode());
          });
        }
      };
      const onStatus = ({ status: s }: { status: string }) => {
        if (!options.provider) return; // offline mode stays "offline"
        setStatus(s === "connected" ? "connected" : s === "connecting" ? "connecting" : "disconnected");
        editor.dispatchCommand(CONNECTED_COMMAND, s === "connected");
      };
      provider.on("sync", onSync);
      provider.on("status", onStatus);

      initLocalState(provider, name, color, false, data);

      const updateUndoState = () => {
        editor.dispatchCommand(CAN_UNDO_COMMAND, undoManager.undoStack.length > 0);
        editor.dispatchCommand(CAN_REDO_COMMAND, undoManager.redoStack.length > 0);
      };
      undoManager.on("stack-item-added", updateUndoState);
      undoManager.on("stack-item-popped", updateUndoState);
      undoManager.on("stack-cleared", updateUndoState);

      const cursorsHost = document.createElement("div");
      cursorsHost.className = "ed-collab-cursors";
      cursorsHost.setAttribute("aria-hidden", "true");

      ctx.onDispose(
        mergeRegister(
          editor.registerUpdateListener(({ prevEditorState, editorState, dirtyElements, dirtyLeaves, normalizedNodes, tags }) => {
            if (tags.has(SKIP_COLLAB_TAG)) return;
            syncLexicalUpdateToYjs(
              binding,
              provider,
              prevEditorState,
              editorState,
              dirtyElements,
              dirtyLeaves,
              normalizedNodes,
              tags,
            );
          }),
          // Yjs owns history: intercept before the local HistoryExtension (if any).
          editor.registerCommand(UNDO_COMMAND, () => (undoManager.undo(), true), COMMAND_PRIORITY_LOW),
          editor.registerCommand(REDO_COMMAND, () => (undoManager.redo(), true), COMMAND_PRIORITY_LOW),
          editor.registerCommand(
            FOCUS_COMMAND,
            () => (setLocalStateFocus(provider, name, color, true, data), false),
            COMMAND_PRIORITY_EDITOR,
          ),
          editor.registerCommand(
            BLUR_COMMAND,
            () => (setLocalStateFocus(provider, name, color, false, data), false),
            COMMAND_PRIORITY_EDITOR,
          ),
          editor.registerRootListener((root) => {
            const host = options.cursorsContainer?.() ?? root?.parentElement ?? null;
            if (host && root) {
              if (getComputedStyle(host).position === "static") host.style.position = "relative";
              host.append(cursorsHost);
              binding.cursorsContainer = cursorsHost;
            } else {
              cursorsHost.remove();
            }
          }),
          () => {
            sharedRoot.unobserveDeep(onYjsChange as never);
            provider.awareness.off("update", onAwareness);
            provider.off("sync", onSync);
            provider.off("status", onStatus);
            undoManager.destroy();
            cursorsHost.remove();
            editorRef = null;
          },
        ),
      );

      // Offline provider: "sync" immediately so the doc is usable at once.
      if (!options.provider) void whenLoaded.then(() => provider.connect());
    },
  });

  return {
    plugin,
    doc,
    provider,
    whenLoaded,
    connect() {
      if (options.provider) setStatus("connecting");
      void provider.connect();
    },
    disconnect() {
      provider.disconnect();
      if (options.provider) setStatus("disconnected");
    },
    status: () => status,
    peers,
    onPeers: (fn) => emitter.on("peers", fn),
    onStatus: (fn) => emitter.on("status", fn),
    async saveVersion(label) {
      if (!editorRef) throw new Error("[editor/collaboration] Plugin is not attached to an editor.");
      const version: Version = {
        id: `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        label: label ?? new Date().toLocaleString(),
        createdAt: Date.now(),
        author: options.user.name,
        document: editorRef.getDocument(),
      };
      await versions.save(options.id, version);
      return version;
    },
    listVersions: () => versions.list(options.id),
    async restoreVersion(versionId) {
      const version = await versions.get(options.id, versionId);
      if (!version || !editorRef) return false;
      // A normal edit: syncs to every peer and is undoable.
      editorRef.setDocument(version.document);
      return true;
    },
    destroy() {
      provider.disconnect();
      persistence?.destroy();
      if (provider instanceof LocalProvider) provider.destroy();
      emitter.clear();
    },
  };
}
