import { $getMarkIDs, $isMarkNode, $unwrapMarkNode, $wrapSelectionInMarkNode, MarkExtension, type MarkNode } from "@lexical/mark";
import { definePlugin, type EditorInstance, type EditorPlugin, Emitter } from "@nemotron/core";
import {
  $createRangeSelection,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  type EditorState,
} from "lexical";
import { type CommentAuthor, type CommentStore, type CommentThread, memoryCommentStore } from "./store";

export interface CommentsOptions {
  user: CommentAuthor;
  store?: CommentStore;
  /** Generate ids (e.g. ULIDs from your backend). */
  generateId?: () => string;
}

export interface ThreadView extends CommentThread {
  /** False when the anchored text has been deleted from the document. */
  anchored: boolean;
}

export interface CommentsController {
  plugin: EditorPlugin;
  store: CommentStore;
  threads(): ThreadView[];
  activeThreadIds(): string[];
  subscribe(fn: () => void): () => void;
  /** Fired when the user asks to comment (Mod-Alt-M); show your comment UI. */
  onRequest(fn: () => void): () => void;
  /** Comment on the current selection. Returns thread id or null if nothing selected. */
  addThread(body: string): string | null;
  reply(threadId: string, body: string): void;
  resolve(threadId: string, resolved?: boolean): void;
  remove(threadId: string): void;
  /** Suggest replacing the current selection. */
  propose(replacement: string, note?: string): string | null;
  accept(threadId: string): boolean;
  reject(threadId: string): void;
  /** Move the caret to a thread's anchor and scroll it into view. */
  focus(threadId: string): boolean;
}

const uid = () => `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function createComments(options: CommentsOptions): CommentsController {
  const store = options.store ?? memoryCommentStore();
  const makeId = options.generateId ?? uid;
  const emitter = new Emitter<{ change: undefined; request: undefined }>();
  let editor: EditorInstance | null = null;
  let active: string[] = [];
  let anchoredIds = new Set<string>();

  const need = () => {
    if (!editor) throw new Error("[editor/comments] Add comments.plugin to createEditor({ plugins }) first.");
    return editor;
  };

  /** Mark nodes carrying an id, inside a read/update. */
  const markIndex = new Map<string, string[]>();
  const $marksFor = (id: string): MarkNode[] =>
    [...markIndex.entries()]
      .filter(([, ids]) => ids.includes(id))
      .map(([key]) => $getNodeByKey(key))
      .filter((n): n is MarkNode => $isMarkNode(n) && n.hasID(id));

  function wrapSelection(id: string): string | null {
    let quote: string | null = null;
    need().lexical.update(
      () => {
        const sel = $getSelection();
        if (!$isRangeSelection(sel) || sel.isCollapsed()) return;
        quote = sel.getTextContent();
        $wrapSelectionInMarkNode(sel, sel.isBackward(), id);
      },
      { discrete: true },
    );
    return quote;
  }

  function unwrap(id: string): void {
    need().lexical.update(
      () => {
        for (const mark of $marksFor(id)) {
          mark.deleteID(id);
          if (mark.getIDs().length === 0) $unwrapMarkNode(mark);
        }
      },
      { discrete: true },
    );
  }

  const comment = (body: string) => ({ id: makeId(), author: options.user, body, createdAt: Date.now() });

  const controller: CommentsController = {
    store,
    plugin: definePlugin({
      name: "@nemotron/comments",
      extensions: [MarkExtension],
      setup(ctx) {
        editor = ctx.editor;
        const lexical = ctx.lexical;

        // Incremental index of mark nodes (key → thread ids), maintained by a
        // mutation listener: no whole-document scans on keystrokes.
        const refreshAnchors = () => {
          const ids = new Set<string>();
          for (const list of markIndex.values()) for (const id of list) ids.add(id);
          const changed = ids.size !== anchoredIds.size || [...ids].some((i) => !anchoredIds.has(i));
          anchoredIds = ids;
          return changed;
        };

        const refreshActive = () => {
          const next = lexical.getEditorState().read(() => {
            const sel = $getSelection();
            if (!$isRangeSelection(sel)) return [];
            const node = sel.anchor.getNode();
            if (!$isTextNode(node)) return [];
            return ($getMarkIDs(node, sel.anchor.offset) ?? []).filter((id) => !store.get(id)?.resolved);
          });
          const changed = next.join() !== active.join();
          active = next;
          // Visual state for marks only (O(#marks), not O(document)).
          for (const [key, ids] of markIndex) {
            const dom = lexical.getElementByKey(key);
            if (!dom) continue;
            dom.classList.toggle(
              "ed-mark--active",
              ids.some((id) => active.includes(id)),
            );
            dom.classList.toggle(
              "ed-mark--resolved",
              ids.every((id) => store.get(id)?.resolved),
            );
            dom.classList.toggle(
              "ed-mark--suggestion",
              ids.some((id) => store.get(id)?.suggestion?.status === "open"),
            );
            dom.dataset.threads = ids.join(" ");
          }
          return changed;
        };

        /**
         * Keep the mark index current in O(dirty + marks) per update:
         * new/changed marks always appear in dirtyElements; deletions are
         * found by pruning indexed keys. A wholesale state swap
         * (setEditorState) reports no dirty nodes, so it triggers a rescan.
         * Works headless (no DOM reconciliation needed, unlike mutation listeners).
         */
        const indexFrom = (state: EditorState, dirty: Iterable<string> | null) => {
          const map = state._nodeMap;
          if (dirty === null) {
            markIndex.clear();
            for (const [key, node] of map) if ($isMarkNode(node)) markIndex.set(key, node.getIDs());
            return;
          }
          for (const key of dirty) {
            const node = map.get(key) ?? null;
            if ($isMarkNode(node)) markIndex.set(key, node.getIDs());
          }
          for (const key of [...markIndex.keys()]) if (!$isMarkNode(map.get(key) ?? null)) markIndex.delete(key);
        };
        indexFrom(lexical.getEditorState(), null);
        refreshAnchors();

        ctx.onDispose(
          lexical.registerUpdateListener(({ editorState, prevEditorState, dirtyElements, dirtyLeaves }) => {
            const swapped = dirtyElements.size === 0 && dirtyLeaves.size === 0 && editorState !== prevEditorState;
            editorState.read(() => indexFrom(editorState, swapped ? null : dirtyElements.keys()));
            const a = refreshAnchors();
            const b = refreshActive();
            if (a || b) emitter.emit("change", undefined);
          }),
        );
        ctx.onDispose(
          store.subscribe(() => {
            refreshActive();
            emitter.emit("change", undefined);
          }),
        );
        ctx.onDispose(() => {
          editor = null;
        });

        ctx.registerCommand<string>({
          id: "comments.add",
          label: "Comment",
          run: (_e, body) => controller.addThread(body ?? "") !== null,
          isEnabled: (e) =>
            e.lexical.getEditorState().read(() => {
              const s = $getSelection();
              return $isRangeSelection(s) && !s.isCollapsed();
            }),
        });
        ctx.registerCommand<string>({ id: "comments.resolve", run: (_e, id) => controller.resolve(id) });
        ctx.registerCommand<string>({ id: "suggestions.accept", run: (_e, id) => controller.accept(id) });
        ctx.registerCommand<string>({ id: "suggestions.reject", run: (_e, id) => controller.reject(id) });
        // UI decides how to collect the comment body (popover, sidebar...).
        ctx.registerKeyboardShortcut({ keys: "Mod-Alt-m", command: () => (emitter.emit("request", undefined), true) });
      },
    }),

    threads: () => store.list().map((t) => ({ ...t, anchored: anchoredIds.has(t.id) })),
    activeThreadIds: () => active,
    subscribe: (fn) => emitter.on("change", fn),
    onRequest: (fn) => emitter.on("request", fn),

    addThread(body) {
      const id = makeId();
      const quote = wrapSelection(id);
      if (quote === null) return null;
      store.upsert({ id, quote, createdAt: Date.now(), resolved: false, comments: body.trim() ? [comment(body.trim())] : [] });
      return id;
    },

    reply(threadId, body) {
      const t = store.get(threadId);
      if (!t || !body.trim()) return;
      store.upsert({ ...t, comments: [...t.comments, comment(body.trim())] });
    },

    resolve(threadId, resolved = true) {
      const t = store.get(threadId);
      if (t) store.upsert({ ...t, resolved });
    },

    remove(threadId) {
      unwrap(threadId);
      store.remove(threadId);
    },

    propose(replacement, note) {
      const id = makeId();
      const quote = wrapSelection(id);
      if (quote === null) return null;
      store.upsert({
        id,
        quote,
        createdAt: Date.now(),
        resolved: false,
        comments: note ? [comment(note)] : [],
        suggestion: { original: quote, replacement, status: "open" },
      });
      return id;
    },

    accept(threadId) {
      const t = store.get(threadId);
      if (!t?.suggestion || t.suggestion.status !== "open") return false;
      let ok = false;
      need().lexical.update(
        () => {
          const marks = $marksFor(threadId);
          const first = marks[0];
          if (!first) return;
          // Replace the anchored text only if it still matches what was suggested on.
          const current = marks.map((m) => m.getTextContent()).join("");
          if (current !== t.suggestion!.original) return;
          const sel = $createRangeSelection();
          const firstText = first.getFirstDescendant();
          const last = marks[marks.length - 1]!.getLastDescendant();
          if (!$isTextNode(firstText) || !$isTextNode(last)) return;
          sel.anchor.set(firstText.getKey(), 0, "text");
          sel.focus.set(last.getKey(), last.getTextContentSize(), "text");
          $setSelection(sel);
          sel.insertText(t.suggestion!.replacement);
          for (const m of $marksFor(threadId)) {
            m.deleteID(threadId);
            if (m.getIDs().length === 0) $unwrapMarkNode(m);
          }
          ok = true;
        },
        { discrete: true },
      );
      if (ok) store.upsert({ ...t, resolved: true, suggestion: { ...t.suggestion, status: "accepted" } });
      return ok;
    },

    reject(threadId) {
      const t = store.get(threadId);
      if (!t?.suggestion) return;
      unwrap(threadId);
      store.upsert({ ...t, resolved: true, suggestion: { ...t.suggestion, status: "rejected" } });
    },

    focus(threadId) {
      const e = need();
      let found = false;
      e.lexical.update(() => {
        const mark = $marksFor(threadId)[0];
        if (!mark) return;
        mark.selectStart();
        found = true;
      });
      if (found) {
        e.focus();
        queueMicrotask(() => {
          const el = e.lexical.getRootElement()?.querySelector(`[data-threads~="${CSS.escape(threadId)}"]`);
          el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
        });
      }
      return found;
    },
  };
  return controller;
}
