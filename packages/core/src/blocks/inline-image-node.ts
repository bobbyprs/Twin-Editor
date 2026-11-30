import {
  $applyNodeReplacement,
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import { filterStyle } from "../security/sanitize";
import { sanitizeUrl } from "../security/url";

/**
 * An image that flows inline with text: email signatures, icons in table
 * cells, linked logos, emoji-like pictures. Pasted `<img>` elements become this
 * node, so HTML from Outlook, Gmail, Word or web pages keeps its pictures.
 * (Large standalone images are the `image` block in @nemotron/media.)
 */
export type SerializedInlineImageNode = Spread<
  {
    type: "inline-image";
    version: 1;
    src: string;
    alt: string;
    title: string;
    width: string;
    height: string;
    style: string;
  },
  SerializedLexicalNode
>;

export interface InlineImagePayload {
  src: string;
  alt?: string;
  title?: string;
  width?: string | number;
  height?: string | number;
  style?: string;
}

const IMAGE_CSS = new Set([
  "width",
  "height",
  "max-width",
  "max-height",
  "min-width",
  "min-height",
  "vertical-align",
  "border",
  "border-width",
  "border-style",
  "border-color",
  "border-radius",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "display",
  "float",
]);

const dimension = (v: unknown): string => {
  const s = String(v ?? "").trim();
  return /^\d+(\.\d+)?(px|%)?$/.test(s) ? s : "";
};

export class InlineImageNode extends DecoratorNode<null> {
  __src: string;
  __alt: string;
  __title: string;
  __width: string;
  __height: string;
  __imgStyle: string;

  static override getType(): string {
    return "inline-image";
  }

  static override clone(node: InlineImageNode): InlineImageNode {
    return new InlineImageNode(
      {
        src: node.__src,
        alt: node.__alt,
        title: node.__title,
        width: node.__width,
        height: node.__height,
        style: node.__imgStyle,
      },
      node.__key,
    );
  }

  constructor(payload: InlineImagePayload, key?: NodeKey) {
    super(key);
    this.__src = sanitizeUrl(payload.src, { allowDataImages: true }) ?? "";
    this.__alt = payload.alt ?? "";
    this.__title = payload.title ?? "";
    this.__width = dimension(payload.width);
    this.__height = dimension(payload.height);
    this.__imgStyle = filterStyle(payload.style ?? "", IMAGE_CSS);
  }

  static override importJSON(json: SerializedInlineImageNode): InlineImageNode {
    return $createInlineImageNode(json);
  }

  override exportJSON(): SerializedInlineImageNode {
    const n = this.getLatest();
    return {
      ...super.exportJSON(),
      type: "inline-image",
      version: 1,
      src: n.__src,
      alt: n.__alt,
      title: n.__title,
      width: n.__width,
      height: n.__height,
      style: n.__imgStyle,
    };
  }

  static override importDOM(): DOMConversionMap | null {
    return {
      img: (el: HTMLElement) => {
        const src = el.getAttribute("src");
        if (!src || sanitizeUrl(src, { allowDataImages: true }) === null) return null;
        return {
          priority: 0,
          conversion: () => ({
            node: $createInlineImageNode({
              src,
              alt: el.getAttribute("alt") ?? "",
              title: el.getAttribute("title") ?? "",
              width: el.getAttribute("width") ?? "",
              height: el.getAttribute("height") ?? "",
              style: el.getAttribute("style") ?? "",
            }),
          }),
        };
      },
    };
  }

  override exportDOM(): DOMExportOutput {
    return { element: this.renderImg() };
  }

  override createDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "ed-inline-image";
    span.append(this.renderImg());
    return span;
  }

  override updateDOM(prev: InlineImageNode, dom: HTMLElement): boolean {
    if (
      prev.__src !== this.__src ||
      prev.__alt !== this.__alt ||
      prev.__width !== this.__width ||
      prev.__height !== this.__height ||
      prev.__imgStyle !== this.__imgStyle ||
      prev.__title !== this.__title
    ) {
      dom.replaceChildren(this.renderImg());
    }
    return false;
  }

  override decorate(): null {
    return null;
  }

  override isInline(): boolean {
    return true;
  }

  override getTextContent(): string {
    return "";
  }

  getSrc(): string {
    return this.getLatest().__src;
  }

  getAlt(): string {
    return this.getLatest().__alt;
  }

  setAlt(alt: string): this {
    const w = this.getWritable();
    w.__alt = alt;
    return w;
  }

  getTitle(): string {
    return this.getLatest().__title;
  }

  setSrc(src: string): this {
    const w = this.getWritable();
    w.__src = sanitizeUrl(src, { allowDataImages: true }) ?? w.__src;
    return w;
  }

  getSize(): { width: string; height: string } {
    const n = this.getLatest();
    return { width: n.__width, height: n.__height };
  }

  /** Set the display size. Inline width/height CSS from pasted HTML is dropped so attributes win. */
  setSize(width: string | number, height: string | number = ""): this {
    const w = this.getWritable();
    w.__width = dimension(width);
    w.__height = dimension(height);
    w.__imgStyle = w.__imgStyle
      .split(";")
      .filter((d) => !/^\s*(width|height|max-width|max-height)\s*:/i.test(d))
      .map((d) => d.trim())
      .filter(Boolean)
      .join("; ");
    return w;
  }

  private renderImg(): HTMLImageElement {
    const img = document.createElement("img");
    if (this.__src) img.setAttribute("src", this.__src);
    img.setAttribute("alt", this.__alt);
    if (this.__title) img.setAttribute("title", this.__title);
    if (this.__width) img.setAttribute("width", this.__width.replace(/px$/, ""));
    if (this.__height) img.setAttribute("height", this.__height.replace(/px$/, ""));
    if (this.__imgStyle) img.setAttribute("style", this.__imgStyle);
    img.draggable = false;
    return img;
  }
}

export function $createInlineImageNode(payload: InlineImagePayload): InlineImageNode {
  return $applyNodeReplacement(new InlineImageNode(payload));
}

export function $isInlineImageNode(node: LexicalNode | null | undefined): node is InlineImageNode {
  return node instanceof InlineImageNode;
}
