import {
  $applyNodeReplacement,
  $createParagraphNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type EditorConfig,
  ElementNode,
  type LexicalNode,
  type NodeKey,
  type RangeSelection,
  type SerializedElementNode,
  type Spread,
} from "lexical";

export const CALLOUT_VARIANTS = ["info", "note", "tip", "success", "warning", "alert"] as const;
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number];

export type SerializedCalloutNode = Spread<{ type: "callout"; variant: CalloutVariant }, SerializedElementNode>;

const LABELS: Record<CalloutVariant, string> = {
  info: "Information",
  note: "Note",
  tip: "Tip",
  success: "Success",
  warning: "Warning",
  alert: "Alert",
};

function normalizeVariant(v: unknown): CalloutVariant {
  return (CALLOUT_VARIANTS as readonly unknown[]).includes(v) ? (v as CalloutVariant) : "info";
}

/**
 * Callout / Alert / Note / Warning / Information box.
 *
 * An editable *container* block (a shadow root, like a table cell), so it
 * holds paragraphs, lists and code — unlike atomic SDK blocks.
 */
export class CalloutNode extends ElementNode {
  __variant: CalloutVariant;

  static override getType(): string {
    return "callout";
  }

  static override clone(node: CalloutNode): CalloutNode {
    return new CalloutNode(node.__variant, node.__key);
  }

  constructor(variant: CalloutVariant = "info", key?: NodeKey) {
    super(key);
    this.__variant = normalizeVariant(variant);
  }

  static override importJSON(json: SerializedCalloutNode): CalloutNode {
    return $createCalloutNode(json.variant).updateFromJSON(json);
  }

  override exportJSON(): SerializedCalloutNode {
    return { ...super.exportJSON(), type: "callout", variant: this.getVariant() };
  }

  static override importDOM(): DOMConversionMap | null {
    return {
      aside: (el: HTMLElement) =>
        el.hasAttribute("data-callout")
          ? { priority: 2, conversion: () => ({ node: $createCalloutNode(normalizeVariant(el.getAttribute("data-callout"))) }) }
          : null,
    };
  }

  override exportDOM(): DOMExportOutput {
    const el = document.createElement("aside");
    el.setAttribute("data-callout", this.__variant);
    el.className = `ed-callout ed-callout--${this.__variant}`;
    return { element: el };
  }

  override createDOM(config: EditorConfig): HTMLElement {
    const el = document.createElement("aside");
    const base = (config.theme as { callout?: string }).callout ?? "ed-callout";
    el.className = `${base} ${base}--${this.__variant}`;
    el.setAttribute("data-callout", this.__variant);
    el.setAttribute("role", this.__variant === "alert" || this.__variant === "warning" ? "alert" : "note");
    el.setAttribute("aria-label", LABELS[this.__variant]);
    return el;
  }

  override updateDOM(prev: CalloutNode, dom: HTMLElement): boolean {
    if (prev.__variant !== this.__variant) return true;
    void dom;
    return false;
  }

  override isShadowRoot(): boolean {
    return true;
  }

  override canBeEmpty(): boolean {
    return false;
  }

  /** Backspace at the very start unwraps the callout into plain blocks. */
  override collapseAtStart(_selection: RangeSelection): boolean {
    const children = this.getChildren();
    for (const child of children) this.insertBefore(child);
    if (children.length === 0) this.insertBefore($createParagraphNode());
    this.remove();
    return true;
  }

  getVariant(): CalloutVariant {
    return this.getLatest().__variant;
  }

  setVariant(variant: CalloutVariant): this {
    const w = this.getWritable();
    w.__variant = normalizeVariant(variant);
    return w;
  }
}

export function $createCalloutNode(variant: CalloutVariant = "info"): CalloutNode {
  return $applyNodeReplacement(new CalloutNode(variant));
}

export function $isCalloutNode(node: LexicalNode | null | undefined): node is CalloutNode {
  return node instanceof CalloutNode;
}
