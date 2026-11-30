import type { EditorThemeClasses } from "lexical";
import { Emitter } from "../events";
import { Registry } from "../registry";
import type { Dispose, ThemeDefinition, ThemeTokens } from "../types";

/**
 * Theme engine.
 *
 * Themes are flat token maps emitted as CSS custom properties (`--ed-*`) on
 * the editor root via the CSSOM (`style.setProperty`). No <style> tags are
 * injected, so it works under a strict `style-src 'self'` CSP. The static
 * stylesheet (`@nemotron/core/styles.css`) only *consumes* the variables.
 */

export const lightTheme: ThemeDefinition = {
  name: "light",
  colorScheme: "light",
  tokens: {
    bg: "#ffffff",
    fg: "#1f2328",
    "fg-muted": "#59636e",
    border: "#d1d9e0",
    surface: "#f6f8fa",
    "surface-raised": "#ffffff",
    accent: "#0969da",
    "accent-fg": "#ffffff",
    selection: "rgba(9, 105, 218, 0.18)",
    "focus-ring": "#0969da",
    "code-bg": "#f6f8fa",
    "code-fg": "#1f2328",
    link: "#0969da",
    info: "#0969da",
    note: "#59636e",
    tip: "#1a7f37",
    success: "#1a7f37",
    warning: "#9a6700",
    alert: "#d1242f",
    shadow: "0 8px 24px rgba(31, 35, 40, 0.12)",
    "font-body": "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    "font-mono": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    "font-size": "16px",
    "line-height": "1.6",
    radius: "6px",
    "motion-duration": "120ms",
    // Categorical chart slots, fixed order. Validated (CVD + lightness) on #ffffff.
    "chart-1": "#2a78d6",
    "chart-2": "#eb6834",
    "chart-3": "#1baf7a",
    "chart-4": "#eda100",
    "chart-grid": "#e6e9ed",
  },
};

export const darkTheme: ThemeDefinition = {
  name: "dark",
  colorScheme: "dark",
  extends: "light",
  tokens: {
    bg: "#0d1117",
    fg: "#e6edf3",
    "fg-muted": "#9198a1",
    border: "#3d444d",
    surface: "#151b23",
    "surface-raised": "#1c2128",
    accent: "#4493f8",
    "accent-fg": "#0d1117",
    selection: "rgba(68, 147, 248, 0.3)",
    "focus-ring": "#4493f8",
    "code-bg": "#151b23",
    "code-fg": "#e6edf3",
    link: "#4493f8",
    info: "#4493f8",
    note: "#9198a1",
    tip: "#3fb950",
    success: "#3fb950",
    warning: "#d29922",
    alert: "#f85149",
    shadow: "0 8px 24px rgba(1, 4, 9, 0.6)",
    // Same hues, stepped and re-validated for the dark surface #0d1117.
    "chart-1": "#3987e5",
    "chart-2": "#d95926",
    "chart-3": "#199e70",
    "chart-4": "#c98500",
    "chart-grid": "#262c36",
  },
};

/** Meets WCAG AAA contrast for text; thick focus indicators. */
export const highContrastTheme: ThemeDefinition = {
  name: "high-contrast",
  colorScheme: "dark",
  extends: "dark",
  tokens: {
    bg: "#000000",
    fg: "#ffffff",
    "fg-muted": "#ffffff",
    border: "#ffffff",
    surface: "#000000",
    "surface-raised": "#000000",
    accent: "#ffff00",
    "accent-fg": "#000000",
    selection: "rgba(255, 255, 0, 0.45)",
    "focus-ring": "#ffff00",
    link: "#8cf",
    "code-bg": "#000000",
    "code-fg": "#ffffff",
  },
};

export const BUILTIN_THEMES = [lightTheme, darkTheme, highContrastTheme];

export class ThemeEngine {
  readonly registry = new Registry<ThemeDefinition>("Theme", (t) => t.name);
  private readonly emitter = new Emitter<{ change: string }>();
  private requested: string = "auto";
  private element: HTMLElement | null = null;
  private appliedKeys: string[] = [];
  private mediaDispose: Dispose | null = null;

  constructor(themes: ThemeDefinition[] = BUILTIN_THEMES) {
    for (const t of themes) this.registry.register(t);
  }

  register(theme: ThemeDefinition): Dispose {
    const dispose = this.registry.register(theme);
    if (this.current() === theme.name) this.apply();
    return dispose;
  }

  /** Resolve a theme's full token map, following `extends`. */
  resolve(name: string): ThemeTokens {
    const chain: ThemeDefinition[] = [];
    const seen = new Set<string>();
    let cur = this.registry.get(name);
    while (cur) {
      if (seen.has(cur.name)) throw new Error(`[editor] Theme inheritance cycle at "${cur.name}".`);
      seen.add(cur.name);
      chain.unshift(cur);
      cur = cur.extends ? this.registry.get(cur.extends) : undefined;
    }
    if (chain.length === 0) throw new Error(`[editor] Unknown theme "${name}".`);
    return Object.assign({}, ...chain.map((t) => t.tokens)) as ThemeTokens;
  }

  /** Effective theme name, with "auto" resolved against user preferences. */
  current(): string {
    if (this.requested !== "auto") return this.requested;
    if (typeof matchMedia === "undefined") return "light";
    if (matchMedia("(prefers-contrast: more)").matches && this.registry.has("high-contrast")) return "high-contrast";
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  set(name: string): void {
    if (name !== "auto" && !this.registry.has(name)) throw new Error(`[editor] Unknown theme "${name}".`);
    this.requested = name;
    this.watchMedia();
    this.apply();
  }

  attach(element: HTMLElement): Dispose {
    this.element = element;
    this.watchMedia();
    this.apply();
    return () => {
      this.clear();
      this.element = null;
      this.mediaDispose?.();
      this.mediaDispose = null;
    };
  }

  onChange(fn: (name: string) => void): Dispose {
    return this.emitter.on("change", fn);
  }

  private apply(): void {
    const el = this.element;
    if (!el) return;
    const name = this.current();
    const theme = this.registry.get(name);
    const tokens = this.resolve(name);
    this.clear();
    for (const [token, value] of Object.entries(tokens)) {
      const key = `--ed-${token}`;
      el.style.setProperty(key, value);
      this.appliedKeys.push(key);
    }
    el.style.setProperty("color-scheme", theme?.colorScheme ?? "light");
    el.dataset.edTheme = name;
    this.emitter.emit("change", name);
  }

  private clear(): void {
    if (!this.element) return;
    for (const key of this.appliedKeys) this.element.style.removeProperty(key);
    this.appliedKeys = [];
  }

  private watchMedia(): void {
    this.mediaDispose?.();
    this.mediaDispose = null;
    if (this.requested !== "auto" || typeof matchMedia === "undefined" || !this.element) return;
    const queries = [matchMedia("(prefers-color-scheme: dark)"), matchMedia("(prefers-contrast: more)")];
    const onChange = () => this.apply();
    for (const q of queries) q.addEventListener?.("change", onChange);
    this.mediaDispose = () => {
      for (const q of queries) q.removeEventListener?.("change", onChange);
    };
  }
}

/** Lexical theme class map: stable `ed-*` class names styled by styles.css. */
export const lexicalThemeClasses: EditorThemeClasses = {
  paragraph: "ed-p",
  quote: "ed-quote",
  heading: { h1: "ed-h1", h2: "ed-h2", h3: "ed-h3", h4: "ed-h4", h5: "ed-h5", h6: "ed-h6" },
  list: {
    ul: "ed-ul",
    ol: "ed-ol",
    listitem: "ed-li",
    listitemChecked: "ed-li--checked",
    listitemUnchecked: "ed-li--unchecked",
    nested: { listitem: "ed-li--nested" },
    olDepth: ["ed-ol--1", "ed-ol--2", "ed-ol--3", "ed-ol--4", "ed-ol--5"],
    ulDepth: ["ed-ul--1", "ed-ul--2", "ed-ul--3", "ed-ul--4", "ed-ul--5"],
  },
  link: "ed-link",
  code: "ed-code-block",
  hr: "ed-hr",
  table: "ed-table",
  tableCell: "ed-td",
  tableCellHeader: "ed-th",
  tableSelection: "ed-table--selection",
  tableCellSelected: "ed-td--selected",
  tableFrozenColumn: "ed-table--frozen-col",
  tableFrozenRow: "ed-table--frozen-row",
  tableRowStriping: "ed-table--striped",
  tableScrollableWrapper: "ed-table-wrap",
  callout: "ed-callout",
  text: {
    bold: "ed-bold",
    italic: "ed-italic",
    underline: "ed-underline",
    strikethrough: "ed-strike",
    underlineStrikethrough: "ed-underline-strike",
    code: "ed-code",
    subscript: "ed-sub",
    superscript: "ed-sup",
    highlight: "ed-highlight",
  },
  mark: "ed-mark",
  markOverlap: "ed-mark--overlap",
  indent: "ed-indent",
  ltr: "ed-ltr",
  rtl: "ed-rtl",
};
