import { $getBlockId } from "@lexical/extension";
import { $getNodeByKey, type LexicalEditor, type NodeKey } from "lexical";
import type { Registry } from "../registry";
import { escapeHtml } from "../security/sanitize";
import type { BlockData, BlockDefinition, BlockView, Dispose, EditorInstance } from "../types";
import { $isBlockNode, type BlockDecoration } from "./block-node";
import { setBlockHost } from "./host-registry";

interface Mounted {
  host: HTMLElement;
  container: HTMLElement;
  blockType: string;
  data: BlockData;
  view: BlockView | void;
  observer?: IntersectionObserver;
  pending: boolean;
}

export interface BlockHostOptions {
  lazy: boolean;
  sanitize(html: string): string;
  onError(error: Error): void;
}

/**
 * Mounts framework-agnostic block renderers into Lexical decorator DOM.
 *
 * - Lazy: blocks mount when they first intersect the viewport, so a
 *   document with 5,000 mermaid diagrams costs nothing until scrolled to.
 * - Incremental: only blocks whose data changed receive `view.update()`.
 * - Resilient: a renderer that throws shows an inline error, never breaks
 *   the editor, and its data is preserved untouched.
 */
export class BlockHost {
  private mounted = new Map<NodeKey, Mounted>();
  private decorations: Record<NodeKey, BlockDecoration> = {};
  private disposers: Dispose[] = [];

  constructor(
    private readonly lexical: LexicalEditor,
    private readonly editor: () => EditorInstance,
    private readonly blocks: Registry<BlockDefinition>,
    private readonly options: BlockHostOptions,
  ) {
    setBlockHost(lexical, {
      toHTML: (type, data) => this.toHTML(type, data),
      toPlainText: (type, data) => this.toPlainText(type, data),
    });
    this.disposers.push(
      lexical.registerDecoratorListener<BlockDecoration>((decorations) => {
        this.decorations = decorations;
        this.reconcile();
      }),
      // A block registered after content loaded (lazy plugin) upgrades its placeholder.
      blocks.subscribe(() => this.remountUnknown()),
      lexical.registerRootListener(() => this.reconcile()),
    );
  }

  /** Called after mount so decorators present at load time are rendered. */
  refresh(): void {
    this.decorations = this.lexical.getDecorators<BlockDecoration>();
    this.reconcile();
  }

  destroy(): void {
    for (const key of [...this.mounted.keys()]) this.unmount(key);
    for (const d of this.disposers) d();
    this.disposers = [];
    setBlockHost(this.lexical, null);
  }

  toHTML(blockType: string, data: BlockData): string {
    const def = this.blocks.get(blockType);
    try {
      const html = def?.serializer?.toHTML?.(data);
      if (html != null) return this.options.sanitize(html);
    } catch (e) {
      this.options.onError(e as Error);
    }
    return `<pre class="ed-block-fallback">${escapeHtml(this.toPlainText(blockType, data))}</pre>`;
  }

  toPlainText(blockType: string, data: BlockData): string {
    const def = this.blocks.get(blockType);
    try {
      const text = def?.serializer?.toPlainText?.(data);
      if (text != null) return text;
    } catch (e) {
      this.options.onError(e as Error);
    }
    return "";
  }

  private reconcile(): void {
    const seen = new Set<NodeKey>();
    for (const [key, deco] of Object.entries(this.decorations)) {
      if (!deco || typeof deco !== "object" || !("blockType" in deco)) continue;
      const host = this.lexical.getElementByKey(key);
      if (!host) continue;
      seen.add(key);
      const existing = this.mounted.get(key);
      if (existing && existing.host === host && existing.blockType === deco.blockType) {
        if (existing.data !== deco.data) {
          existing.data = deco.data;
          if (!existing.pending) this.pushUpdate(key, existing);
        }
        continue;
      }
      if (existing) this.unmount(key);
      this.mount(key, host, deco);
    }
    for (const key of [...this.mounted.keys()]) {
      if (!seen.has(key)) this.unmount(key);
    }
  }

  private remountUnknown(): void {
    for (const [key, m] of this.mounted) {
      if (m.container.dataset.edUnknown === "true" && this.blocks.has(m.blockType)) {
        this.unmount(key);
      }
    }
    this.reconcile();
  }

  private mount(key: NodeKey, host: HTMLElement, deco: BlockDecoration): void {
    host.contentEditable = "false";
    const container = document.createElement("div");
    container.className = "ed-block__body";
    host.replaceChildren(container);

    const def = this.blocks.get(deco.blockType);
    const entry: Mounted = { host, container, blockType: deco.blockType, data: deco.data, view: undefined, pending: true };
    this.mounted.set(key, entry);

    if (def?.estimatedHeight) container.style.minHeight = `${def.estimatedHeight}px`;

    const lazy = (def?.lazy ?? true) && this.options.lazy && typeof IntersectionObserver !== "undefined";
    if (!lazy) {
      this.render(key, entry, def);
      return;
    }
    entry.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          entry.observer?.disconnect();
          entry.observer = undefined;
          this.render(key, entry, def);
        }
      },
      { rootMargin: "400px 0px" },
    );
    entry.observer.observe(host);
  }

  private render(key: NodeKey, entry: Mounted, def: BlockDefinition | undefined): void {
    entry.pending = false;
    const { container } = entry;
    if (!def) {
      container.dataset.edUnknown = "true";
      container.setAttribute("role", "note");
      container.textContent = `Unsupported block "${entry.blockType}". Its content is preserved.`;
      return;
    }
    try {
      entry.view = def.render({
        container,
        data: entry.data,
        blockId: this.blockIdOf(key),
        editable: this.lexical.isEditable(),
        editor: this.editor(),
        update: (next) => this.updateData(key, def, next),
        remove: () => this.lexical.update(() => $getNodeByKey(key)?.remove()),
      });
      container.style.minHeight = "";
    } catch (error) {
      this.showError(container, entry.blockType, error as Error);
    }
  }

  private pushUpdate(key: NodeKey, entry: Mounted): void {
    if (entry.view && entry.view.update) {
      try {
        entry.view.update(entry.data);
      } catch (error) {
        this.showError(entry.container, entry.blockType, error as Error);
      }
      return;
    }
    // Renderer has no incremental path: remount.
    const def = this.blocks.get(entry.blockType);
    this.safeDestroy(entry);
    entry.container.replaceChildren();
    this.render(key, entry, def);
  }

  private updateData(
    key: NodeKey,
    def: BlockDefinition,
    next: Partial<BlockData> | ((prev: Readonly<BlockData>) => BlockData),
  ): void {
    this.lexical.update(() => {
      const node = $getNodeByKey(key);
      if (!$isBlockNode(node)) return;
      const prev = node.getData();
      const data = typeof next === "function" ? next(prev) : { ...prev, ...next };
      if (def.validate && !def.validate(data)) {
        this.options.onError(new Error(`[editor] Block "${def.name}" rejected invalid data.`));
        return;
      }
      node.setData(data);
    });
  }

  private blockIdOf(key: NodeKey): string {
    return this.lexical.getEditorState().read(() => {
      const node = $getNodeByKey(key);
      return (node && $getBlockId(node)) || key;
    });
  }

  private unmount(key: NodeKey): void {
    const entry = this.mounted.get(key);
    if (!entry) return;
    entry.observer?.disconnect();
    this.safeDestroy(entry);
    this.mounted.delete(key);
  }

  private safeDestroy(entry: Mounted): void {
    try {
      entry.view?.destroy?.();
    } catch (error) {
      this.options.onError(error as Error);
    }
    entry.view = undefined;
  }

  private showError(container: HTMLElement, blockType: string, error: Error): void {
    this.options.onError(error);
    container.setAttribute("role", "alert");
    container.textContent = `Block "${blockType}" failed to render. Its content is preserved.`;
  }
}
