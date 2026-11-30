import {
  $applyNodeReplacement,
  $getEditor,
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import type { BlockData } from "../types";
import { getBlockHost } from "./host-registry";

/**
 * ONE Lexical node class hosts EVERY SDK block (mermaid, kanban, jira-card...).
 *
 * Why: Lexical node classes are fixed when the engine is constructed. A
 * single generic node keyed by `blockType` means blocks can be registered at
 * runtime, lazy-loaded, and authored without touching Lexical internals.
 */
export type SerializedBlockNode = Spread<
  { type: "block"; version: 1; blockType: string; data: BlockData },
  SerializedLexicalNode
>;

export interface BlockDecoration {
  key: NodeKey;
  blockType: string;
  data: BlockData;
}

export class BlockNode extends DecoratorNode<BlockDecoration> {
  __blockType: string;
  __data: BlockData;

  static override getType(): string {
    return "block";
  }

  static override clone(node: BlockNode): BlockNode {
    return new BlockNode(node.__blockType, node.__data, node.__key);
  }

  constructor(blockType: string, data: BlockData, key?: NodeKey) {
    super(key);
    this.__blockType = blockType;
    this.__data = data;
  }

  static override importJSON(json: SerializedBlockNode): BlockNode {
    return $createBlockNode(json.blockType, json.data ?? {});
  }

  override exportJSON(): SerializedBlockNode {
    return {
      ...super.exportJSON(),
      type: "block",
      version: 1,
      blockType: this.__blockType,
      data: this.getLatest().__data,
    };
  }

  static override importDOM(): DOMConversionMap | null {
    return {
      div: (el: HTMLElement) => {
        const blockType = el.getAttribute("data-ed-block");
        if (!blockType) return null;
        return {
          priority: 2,
          conversion: () => {
            let data: BlockData = {};
            try {
              const raw = el.getAttribute("data-ed-data");
              if (raw) data = JSON.parse(raw) as BlockData;
            } catch {
              /* malformed data attribute: fall back to defaults */
            }
            return { node: $createBlockNode(blockType, data) };
          },
        };
      },
    };
  }

  override exportDOM(editor: LexicalEditor): DOMExportOutput {
    const host = getBlockHost(editor);
    const el = document.createElement("div");
    el.setAttribute("data-ed-block", this.__blockType);
    el.setAttribute("data-ed-data", JSON.stringify(this.__data));
    el.className = "ed-block";
    const html = host?.toHTML(this.__blockType, this.__data);
    if (html) el.innerHTML = html; // already sanitized by the host
    return { element: el };
  }

  override createDOM(_config: EditorConfig, _editor: LexicalEditor): HTMLElement {
    const el = document.createElement("div");
    el.className = "ed-block";
    el.setAttribute("data-ed-block", this.__blockType);
    el.setAttribute("role", "group");
    el.setAttribute("aria-roledescription", `${this.__blockType} block`);
    return el;
  }

  override updateDOM(): boolean {
    return false;
  }

  override isInline(): boolean {
    return false;
  }

  override getTextContent(): string {
    let editor: LexicalEditor;
    try {
      editor = $getEditor();
    } catch {
      return "";
    }
    return getBlockHost(editor)?.toPlainText(this.__blockType, this.__data) ?? "";
  }

  override decorate(): BlockDecoration {
    return { key: this.__key, blockType: this.__blockType, data: this.__data };
  }

  getBlockType(): string {
    return this.getLatest().__blockType;
  }

  getData(): BlockData {
    return this.getLatest().__data;
  }

  setData(data: BlockData): this {
    const writable = this.getWritable();
    writable.__data = data;
    return writable;
  }
}
export function $createBlockNode(blockType: string, data: BlockData = {}): BlockNode {
  return $applyNodeReplacement(new BlockNode(blockType, data));
}

export function $isBlockNode(node: LexicalNode | null | undefined): node is BlockNode {
  return node instanceof BlockNode;
}
