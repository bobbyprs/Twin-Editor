/**
 * HTML fidelity: keep the *look* of pasted/imported HTML (email signatures,
 * Outlook/Gmail/Word content, newsletters), the way TinyMCE and CKEditor do.
 *
 * Lexical's importers keep structure and basic formats but drop presentational
 * CSS and legacy attributes (cellpadding, valign, bgcolor, <font>...). This
 * module wraps the registered importers and layers the sanitized presentation
 * back on top:
 *
 *   element nodes (table, tr, td/th, p, h1-6, a)  -> ElementNode style
 *   inline text (span, font, b, i, u, a, ...)     -> TextNode style
 *   borderless "layout" tables                    -> layout flag (editing guides only)
 *
 * Rendering and export of element styles go through the editor's DOM render
 * config hooks (see `createHtmlFidelityDOMConfig`).
 */
import { $isTableNode } from "@lexical/table";
import {
  $getState,
  $isElementNode,
  $isTextNode,
  $setState,
  createState,
  DEFAULT_EDITOR_DOM_CONFIG,
  type DOMConversion,
  type DOMConversionOutput,
  type EditorDOMRenderConfig,
  type LexicalEditor,
  type LexicalNode,
  NODE_STATE_DIRECT,
  setDOMStyleFromCSS,
} from "lexical";
import { filterStyle } from "../security/sanitize";

/** Marks a table imported from borderless HTML (a layout table). */
export const layoutTableState = createState("layoutTable", {
  parse: (v) => v === true,
});

/** CSS that applies to block/table elements. Values are sanitized by filterStyle. */
const ELEMENT_CSS_PUBLIC: ReadonlySet<string> = new Set([
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-width",
  "border-style",
  "border-color",
  "border-radius",
  "border-collapse",
  "border-spacing",
  "background-color",
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "vertical-align",
  "white-space",
  "text-transform",
  "text-decoration",
  "table-layout",
  "list-style-type",
]);

/**
 * Presentational CSS of an element node (sanitized). Stored as node state so
 * it persists in JSON, collaborates over Yjs, and is undoable. Lexical's own
 * ElementNode `__style` is neither rendered nor serialized for most nodes.
 */
export const elementStyleState = createState("htmlStyle", {
  parse: (v) => (typeof v === "string" ? filterStyle(v, ELEMENT_CSS_PUBLIC) : ""),
});

export function $getElementStyle(node: LexicalNode): string {
  return $getState(node, elementStyleState);
}

/** Merge CSS into an element's presentational style (`null` value removes a property). */
export function $setElementStyle(node: LexicalNode, css: string): void {
  $setState(node, elementStyleState, (prev) => filterStyle(mergeCss(prev, css), ELEMENT_CSS_PUBLIC));
}

/** CSS that applies to text runs. */
const TEXT_CSS = new Set([
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "letter-spacing",
  "text-transform",
  "line-height",
]);

const INLINE_TAGS = new Set([
  "SPAN",
  "FONT",
  "A",
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "S",
  "STRIKE",
  "SUB",
  "SUP",
  "SMALL",
  "BIG",
  "MARK",
  "CODE",
]);

const px = (v: string | null): string | null => {
  if (!v) return null;
  const s = v.trim();
  if (/^\d+(\.\d+)?$/.test(s)) return `${s}px`;
  if (/^\d+(\.\d+)?(px|%|em|rem|pt)$/.test(s)) return s;
  return null;
};

const colorAttr = (v: string | null) => (v && /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i.test(v.trim()) ? v.trim() : null);

/** <font size=1..7> to CSS, per the HTML spec's legacy mapping. */
const FONT_SIZES = ["", "10px", "13px", "16px", "18px", "24px", "32px", "48px"];

function legacyAttributesToCss(el: HTMLElement): string[] {
  const out: string[] = [];
  const tag = el.tagName;
  const width = px(el.getAttribute("width"));
  const height = px(el.getAttribute("height"));
  if (width && tag !== "IMG") out.push(`width: ${width}`);
  if (height && tag !== "IMG") out.push(`height: ${height}`);
  const bg = colorAttr(el.getAttribute("bgcolor"));
  if (bg) out.push(`background-color: ${bg}`);
  const align = el.getAttribute("align")?.toLowerCase();
  if (align && ["left", "right", "center", "justify"].includes(align)) {
    if (tag === "TABLE") {
      if (align === "center") out.push("margin-left: auto", "margin-right: auto");
    } else out.push(`text-align: ${align}`);
  }
  const valign = el.getAttribute("valign")?.toLowerCase();
  if (valign && ["top", "middle", "bottom", "baseline"].includes(valign)) out.push(`vertical-align: ${valign}`);

  if (tag === "OL" || tag === "UL") {
    const type = el.getAttribute("type");
    const map: Record<string, string> = {
      "1": "decimal",
      a: "lower-alpha",
      A: "upper-alpha",
      i: "lower-roman",
      I: "upper-roman",
      disc: "disc",
      circle: "circle",
      square: "square",
    };
    if (type && map[type]) out.push(`list-style-type: ${map[type]}`);
  }
  if (tag === "TABLE") {
    const spacing = el.getAttribute("cellspacing");
    if (spacing !== null && /^\d+$/.test(spacing)) out.push("border-collapse: separate", `border-spacing: ${spacing}px`);
  }
  if (tag === "TD" || tag === "TH") {
    const table = el.closest("table");
    const pad = table?.getAttribute("cellpadding");
    if (pad && /^\d+$/.test(pad) && !/padding/i.test(el.getAttribute("style") ?? "")) out.push(`padding: ${pad}px`);
    const border = table?.getAttribute("border");
    if (border && /^[1-9]\d*$/.test(border) && !/border/i.test(el.getAttribute("style") ?? "")) {
      out.push(`border: ${border}px solid`);
    }
  }
  if (tag === "FONT") {
    const color = colorAttr(el.getAttribute("color"));
    if (color) out.push(`color: ${color}`);
    const face = el.getAttribute("face");
    if (face && /^[\w\s,'"-]+$/.test(face)) out.push(`font-family: ${face}`);
    const size = el.getAttribute("size");
    if (size && /^[1-7]$/.test(size)) out.push(`font-size: ${FONT_SIZES[Number(size)]}`);
  }
  return out;
}

/** Sanitized presentational CSS for an element: legacy attributes first, inline style wins. */
export function presentationCss(el: HTMLElement, allowed: ReadonlySet<string>): string {
  const merged = [...legacyAttributesToCss(el), el.getAttribute("style") ?? ""].join("; ");
  return filterStyle(merged, allowed);
}

function mergeCss(base: string, extra: string): string {
  if (!extra) return base;
  if (!base) return extra;
  const props = new Map<string, string>();
  for (const css of [base, extra]) {
    for (const decl of css.split(";")) {
      const i = decl.indexOf(":");
      if (i > 0) props.set(decl.slice(0, i).trim(), decl.slice(i + 1).trim());
    }
  }
  return [...props].map(([k, v]) => `${k}: ${v}`).join("; ");
}

function isBorderless(table: HTMLElement): boolean {
  const border = table.getAttribute("border");
  const style = (table.getAttribute("style") ?? "").toLowerCase();
  const hasCssBorder = /(^|;)\s*border(-\w+)?\s*:\s*(?!none|0)/.test(style);
  const cellsHaveBorders = Array.from(table.querySelectorAll(":scope > tbody > tr > td, :scope > tr > td")).some((td) =>
    /(^|;)\s*border(-\w+)?\s*:\s*(?!none|0)/i.test(td.getAttribute("style") ?? ""),
  );
  return (border === null || border === "0") && !hasCssBorder && !cellsHaveBorders;
}

/* ------------------------------------------------------------------ */
/* Text style cascade                                                  */
/* ------------------------------------------------------------------ */

/** Depth of the element whose style was last applied to a text node (deeper wins). */
const appliedDepth = new WeakMap<LexicalNode, number>();

function depthOf(el: Element): number {
  let d = 0;
  for (let n: Element | null = el; n; n = n.parentElement) d++;
  return d;
}

/** Cascade inline text CSS from the inline ancestors up to the nearest block. */
function inlineCascade(el: HTMLElement): string {
  const chain: HTMLElement[] = [];
  for (let n: HTMLElement | null = el; n && INLINE_TAGS.has(n.tagName); n = n.parentElement) chain.unshift(n);
  return chain.reduce((css, node) => mergeCss(css, presentationCss(node, TEXT_CSS)), "");
}

function textStyleForChild(el: HTMLElement): (node: LexicalNode) => LexicalNode {
  const css = inlineCascade(el);
  const depth = depthOf(el);
  return (node) => {
    if (!css || !$isTextNode(node)) return node;
    const prev = appliedDepth.get(node) ?? -1;
    if (depth < prev) return node; // a deeper (more specific) element already styled it
    appliedDepth.set(node, depth);
    const next = node.setStyle(mergeCss(node.getStyle(), css));
    appliedDepth.set(next, depth);
    return next;
  };
}

/* ------------------------------------------------------------------ */
/* Importer wrapping                                                   */
/* ------------------------------------------------------------------ */

type Importer = (el: HTMLElement) => DOMConversion | null;
type ConversionCache = Map<string, Importer[]>;

function wrapTag(
  cache: ConversionCache,
  tag: string,
  wrap: (el: HTMLElement, out: DOMConversionOutput | null) => DOMConversionOutput | null,
): void {
  const originals = cache.get(tag) ?? [];
  const wrapped: Importer = (el) => {
    let best: DOMConversion | null = null;
    for (const importer of originals) {
      const c = importer(el);
      if (c && (!best || (best.priority ?? 0) <= (c.priority ?? 0))) best = c;
    }
    const chosen = best;
    return {
      priority: chosen?.priority ?? 0,
      conversion: (dom) => wrap(dom as HTMLElement, chosen ? chosen.conversion(dom) : null),
    };
  };
  cache.set(tag, [wrapped]);
}

function applyElementStyle(out: DOMConversionOutput | null, css: string): DOMConversionOutput | null {
  if (!out || !css) return out;
  const nodes = Array.isArray(out.node) ? out.node : out.node ? [out.node] : [];
  for (const node of nodes) if ($isElementNode(node)) $setElementStyle(node, css);
  return out;
}

function composeForChild(out: DOMConversionOutput | null, extra: (n: LexicalNode) => LexicalNode): DOMConversionOutput {
  const base = out ?? { node: null };
  const prev = base.forChild;
  return {
    ...base,
    forChild: (node, parent) => {
      const after = prev ? prev(node, parent) : node;
      return after ? extra(after) : after;
    },
  };
}

/**
 * Install fidelity importers on a built editor. Uses the editor's conversion
 * cache (internal but long-stable) so Lexical's own importers still run first.
 */
export function installHtmlFidelity(editor: LexicalEditor): void {
  const cache = (editor as unknown as { _htmlConversions?: ConversionCache })._htmlConversions;
  if (!cache) return;

  wrapTag(cache, "table", (el, out) => {
    const result = applyElementStyle(out, presentationCss(el, ELEMENT_CSS_PUBLIC));
    if (result && isBorderless(el)) {
      const nodes = Array.isArray(result.node) ? result.node : result.node ? [result.node] : [];
      const style = (el.getAttribute("style") ?? "").toLowerCase();
      // Browsers default to separate borders with 2px spacing; keep that unless specified.
      const spacing =
        el.getAttribute("cellspacing") === null && !/border-(spacing|collapse)/.test(style)
          ? "border-collapse: separate; border-spacing: 2px"
          : "";
      for (const node of nodes) {
        if (!$isTableNode(node)) continue;
        $setState(node, layoutTableState, true);
        if (spacing) $setState(node, elementStyleState, (prev) => mergeCss(spacing, prev));
      }
    }
    return result;
  });
  for (const tag of ["tr", "td", "th", "p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "li", "ol", "ul"]) {
    wrapTag(cache, tag, (el, out) => applyElementStyle(out, presentationCss(el, ELEMENT_CSS_PUBLIC)));
  }
  wrapTag(cache, "a", (el, out) => {
    const linkCss = filterStyle(el.getAttribute("style") ?? "", new Set(["text-decoration", "color", "font-weight"]));
    return composeForChild(applyElementStyle(out, linkCss), textStyleForChild(el));
  });
  for (const tag of ["span", "font", "b", "strong", "i", "em", "u", "s", "strike", "sub", "sup", "small", "big", "mark"]) {
    wrapTag(cache, tag, (el, out) => composeForChild(out, textStyleForChild(el)));
  }
}

/* ------------------------------------------------------------------ */
/* Rendering & export                                                  */
/* ------------------------------------------------------------------ */

function tableElement(dom: HTMLElement): HTMLElement {
  return dom.tagName === "TABLE" ? dom : ((dom.querySelector("table") as HTMLElement | null) ?? dom);
}

/** DOM render hooks: element styles are rendered/exported; layout tables get editing guides. */
export function createHtmlFidelityDOMConfig(): Partial<EditorDOMRenderConfig> {
  return {
    $decorateDOM: (node, prevNode, dom, editor) => {
      DEFAULT_EDITOR_DOM_CONFIG.$decorateDOM(node, prevNode, dom, editor);
      if (!$isElementNode(node) || node.getType() === "root") return;
      const target = $isTableNode(node) ? tableElement(dom) : dom;
      const style = $getElementStyle(node);
      const prevStyle = prevNode && $isElementNode(prevNode) ? $getState(prevNode, elementStyleState, NODE_STATE_DIRECT) : "";
      if (style !== prevStyle || prevNode === null) setDOMStyleFromCSS(target.style, style, prevStyle);
      if ($isTableNode(node)) target.classList.toggle("ed-table--layout", $getState(node, layoutTableState));
    },
    $exportDOM: (node, editor) => {
      const output = DEFAULT_EDITOR_DOM_CONFIG.$exportDOM(node, editor);
      const element = output.element;
      if (!$isElementNode(node) || !element || !(element instanceof HTMLElement)) return output;
      const style = $getElementStyle(node);
      if (style) element.setAttribute("style", mergeCss(element.getAttribute("style") ?? "", style));
      if ($isTableNode(node) && $getState(node, layoutTableState)) {
        const table = tableElement(element);
        table.setAttribute("border", "0");
        const spacing = /border-spacing:\s*(\d+)px/.exec(style)?.[1];
        if (spacing) table.setAttribute("cellspacing", spacing); // Outlook ignores border-spacing
        table.classList.remove("ed-table--layout");
      }
      return output;
    },
  };
}
