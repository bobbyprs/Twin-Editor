import createDOMPurify, { type DOMPurify } from "dompurify";
import { isAllowedEmbedHost, sanitizeUrl } from "./url";

/**
 * HTML sanitization. Every HTML string that enters the editor (paste,
 * import, block serializer output) and leaves it (export) passes through
 * here. Uses a *dedicated* DOMPurify instance per window so our hooks never
 * leak into the host application's global DOMPurify.
 */

export const DEFAULT_ALLOWED_TAGS: readonly string[] = [
  // Legacy formatting tags common in email/Word HTML (converted to CSS on import).
  "big",
  "center",
  "font",
  "strike",
  "a",
  "abbr",
  "aside",
  "audio",
  "b",
  "blockquote",
  "br",
  "caption",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "details",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "input",
  "ins",
  "kbd",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "q",
  "s",
  "samp",
  "small",
  "source",
  "span",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "track",
  "u",
  "ul",
  "video",
];

export const DEFAULT_ALLOWED_ATTRS: readonly string[] = [
  // Legacy presentational attributes used by email signatures / Outlook / Word HTML.
  "align",
  "bgcolor",
  "border",
  "cellpadding",
  "cellspacing",
  "color",
  "face",
  "size",
  "valign",
  "alt",
  "aria-checked",
  "aria-label",
  "checked",
  "cite",
  "class",
  "colspan",
  "controls",
  "datetime",
  "dir",
  "disabled",
  "height",
  "href",
  "lang",
  "loading",
  "open",
  "role",
  "rowspan",
  "scope",
  "src",
  "start",
  "style",
  "title",
  "type",
  "value",
  "width",
];

/** CSS properties that may survive sanitization. Everything else is dropped. */
export const DEFAULT_ALLOWED_CSS: ReadonlySet<string> = new Set([
  // Text
  "color",
  "background-color",
  "font",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "font-variant",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-align",
  "text-decoration",
  "text-decoration-line",
  "text-decoration-color",
  "text-indent",
  "text-transform",
  "vertical-align",
  "white-space",
  // Box (presentation only: no position/z-index/transform, so content can't overlay the UI)
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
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
  "padding-inline-start",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-width",
  "border-style",
  "border-color",
  "border-radius",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "display",
  "float",
  // Tables
  "border-collapse",
  "border-spacing",
  "table-layout",
  "list-style-type",
]);

const DANGEROUS_CSS_VALUE = /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|-moz-binding/i;

export interface SanitizeOptions {
  /** Hosts whose https iframes are allowed, e.g. "youtube-nocookie.com". */
  allowedEmbedHosts?: readonly string[];
  allowDataImages?: boolean;
  /** Restrict `class` attributes to this prefix. Default "ed-". */
  classPrefix?: string;
  extraTags?: string[];
  extraAttrs?: string[];
}

type Win = Window & typeof globalThis;
const purifiers = new WeakMap<object, DOMPurify>();

function getPurifier(win: Win): DOMPurify {
  let purifier = purifiers.get(win);
  if (!purifier) {
    purifier = createDOMPurify(win);
    purifiers.set(win, purifier);
  }
  return purifier;
}

/** Keep only allowlisted CSS declarations with non-dangerous values. */
export function filterStyle(style: string, allowed: ReadonlySet<string> = DEFAULT_ALLOWED_CSS): string {
  const out: string[] = [];
  for (const decl of style.split(";")) {
    const idx = decl.indexOf(":");
    if (idx < 0) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const value = decl.slice(idx + 1).trim();
    if (!prop || !value || !allowed.has(prop) || DANGEROUS_CSS_VALUE.test(value)) continue;
    out.push(`${prop}: ${value}`);
  }
  return out.join("; ");
}

/** Sanitize HTML using the global `window`. */
export function sanitizeHtml(html: string, options: SanitizeOptions = {}): string {
  if (typeof window === "undefined") {
    throw new Error("[editor] sanitizeHtml requires a DOM. On the server use sanitizeHtmlWith(jsdomWindow, html).");
  }
  return sanitizeHtmlWith(window as Win, html, options);
}

/** Sanitize HTML with an explicit window (SSR / workers with jsdom / linkedom). */
export function sanitizeHtmlWith(win: Win, html: string, options: SanitizeOptions = {}): string {
  const purifier = getPurifier(win);
  const embedHosts = options.allowedEmbedHosts ?? [];
  const classPrefix = options.classPrefix ?? "ed-";

  const tags = [...DEFAULT_ALLOWED_TAGS, ...(options.extraTags ?? [])];
  const attrs = [...DEFAULT_ALLOWED_ATTRS, ...(options.extraAttrs ?? [])];
  if (embedHosts.length > 0) {
    tags.push("iframe");
    attrs.push("allow", "allowfullscreen", "frameborder", "referrerpolicy", "sandbox");
  }

  purifier.removeAllHooks();
  purifier.addHook("uponSanitizeAttribute", (node, data) => {
    const name = data.attrName;
    if (name === "style") {
      data.attrValue = filterStyle(data.attrValue);
      if (!data.attrValue) data.keepAttr = false;
    } else if (name === "class") {
      data.attrValue = data.attrValue
        .split(/\s+/)
        .filter((c) => c.startsWith(classPrefix))
        .join(" ");
      if (!data.attrValue) data.keepAttr = false;
    } else if (name === "href" || name === "src" || name === "cite") {
      const isImg = node.nodeName === "IMG" || node.nodeName === "SOURCE";
      const safe = sanitizeUrl(data.attrValue, { allowDataImages: isImg && !!options.allowDataImages });
      if (safe === null) data.keepAttr = false;
      else data.attrValue = safe;
    } else if (name === "type" && node.nodeName === "INPUT" && data.attrValue !== "checkbox") {
      data.keepAttr = false;
    }
  });
  purifier.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    if (el.nodeName === "A" && el.getAttribute("href")) {
      el.setAttribute("rel", "noopener noreferrer nofollow");
    }
    if (el.nodeName === "IFRAME") {
      const src = el.getAttribute("src") ?? "";
      if (!isAllowedEmbedHost(src, embedHosts)) {
        el.remove();
        return;
      }
      el.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation allow-popups");
      el.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    }
    if (el.nodeName === "INPUT") el.setAttribute("disabled", "");
  });

  try {
    const clean = purifier.sanitize(html, {
      ALLOWED_TAGS: tags,
      ALLOWED_ATTR: attrs,
      ALLOW_DATA_ATTR: true,
      FORBID_TAGS: ["script", "style", "object", "embed", "form", "base", "meta", "link", "svg", "math"],
      KEEP_CONTENT: true,
    });
    return /<(font|center)\b/i.test(clean) ? modernizeLegacyTags(win, clean) : clean;
  } finally {
    purifier.removeAllHooks();
  }
}

const FONT_SIZES = ["", "10px", "13px", "16px", "18px", "24px", "32px", "48px"];

/**
 * <font> and <center> are not inline/block-aware for engines (whitespace next
 * to them collapses, attributes are lost). Rewrite them to <span>/<div> with
 * equivalent, filtered CSS. Input is already sanitized.
 */
function modernizeLegacyTags(win: Win, html: string): string {
  const doc = new win.DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  for (const font of Array.from(doc.body.querySelectorAll("font"))) {
    const span = doc.createElement("span");
    const css: string[] = [];
    const color = font.getAttribute("color");
    if (color) css.push(`color: ${color}`);
    const face = font.getAttribute("face");
    if (face) css.push(`font-family: ${face}`);
    const size = font.getAttribute("size");
    if (size && /^[1-7]$/.test(size)) css.push(`font-size: ${FONT_SIZES[Number(size)]}`);
    const style = filterStyle([...css, font.getAttribute("style") ?? ""].join("; "));
    if (style) span.setAttribute("style", style);
    span.append(...Array.from(font.childNodes));
    font.replaceWith(span);
  }
  for (const center of Array.from(doc.body.querySelectorAll("center"))) {
    const div = doc.createElement("div");
    div.setAttribute("style", "text-align: center");
    div.append(...Array.from(center.childNodes));
    center.replaceWith(div);
  }
  return doc.body.innerHTML;
}

/** Escape text for safe interpolation into HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
