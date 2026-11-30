/**
 * Public type surface of @nemotron/core.
 *
 * Everything in this file is part of the semver-stable API. Changes here
 * require an RFC (see GOVERNANCE.md) and a major version bump when breaking.
 */
import type {
  AnyLexicalExtensionArgument,
  Klass,
  LexicalEditor,
  LexicalNode,
  LexicalNodeReplacement,
  SerializedEditorState,
} from "lexical";

/* ------------------------------------------------------------------ */
/* Disposables                                                         */
/* ------------------------------------------------------------------ */

/** Every `register*` call returns a function that undoes it. */
export type Dispose = () => void;

/* ------------------------------------------------------------------ */
/* Document model                                                      */
/* ------------------------------------------------------------------ */

export const DOCUMENT_FORMAT = "editor-document" as const;
export const DOCUMENT_SCHEMA_VERSION = 1 as const;

/**
 * Canonical persisted document. A versioned envelope around Lexical's
 * serialized state so that the on-disk format can be migrated
 * independently of Lexical releases.
 */
export interface EditorDocument {
  format: typeof DOCUMENT_FORMAT;
  schemaVersion: number;
  /** Lexical serialized state. Root children are the document's blocks. */
  content: SerializedEditorState;
  /** Free-form metadata: title, authors, language, etc. */
  meta?: Record<string, unknown>;
}

export type DocumentFormat = "json" | "html" | "markdown" | "text";

/** A lightweight, read-only projection of a top-level block. */
export interface BlockSummary {
  id: string;
  /** Lexical node type, e.g. "paragraph", "heading", "block". */
  type: string;
  /** For SDK blocks: the registered block name (e.g. "mermaid"). */
  blockType?: string;
  /** Plain-text preview (truncated to 200 chars). */
  text: string;
}

/* ------------------------------------------------------------------ */
/* Blocks (Custom Block SDK)                                           */
/* ------------------------------------------------------------------ */

export type BlockData = Record<string, unknown>;

export interface BlockRenderContext<TData extends BlockData = BlockData> {
  /** Element owned by the block. Render into it; never outside it. */
  container: HTMLElement;
  data: Readonly<TData>;
  blockId: string;
  editable: boolean;
  /** Persist new data. Goes through validation and undo history. */
  update(next: Partial<TData> | ((prev: Readonly<TData>) => TData)): void;
  /** Remove this block from the document. */
  remove(): void;
  editor: EditorInstance;
}

/** Returned by a renderer so the host can push updates and clean up. */
export interface BlockView<TData extends BlockData = BlockData> {
  update?(data: Readonly<TData>): void;
  destroy?(): void;
}

/**
 * Framework-agnostic renderer. Framework packages (@nemotron/react, ...)
 * adapt components into this shape.
 */
export type BlockRenderer<TData extends BlockData = BlockData> = (ctx: BlockRenderContext<TData>) => BlockView<TData> | void;

export interface BlockSerializer<TData extends BlockData = BlockData> {
  /** Must return HTML; output is sanitized before it leaves the editor. */
  toHTML?(data: Readonly<TData>): string;
  toMarkdown?(data: Readonly<TData>): string;
  toPlainText?(data: Readonly<TData>): string;
  /**
   * Markdown import: given a fenced block body (```block:<name>\n...```),
   * return data. Default implementation parses JSON.
   */
  fromMarkdown?(body: string): TData;
  /** Fence language that imports as this block, e.g. "mermaid" for ```mermaid. */
  fence?: string;
}

export interface BlockDefinition<TData extends BlockData = BlockData> {
  /** Unique id. Third-party blocks should be namespaced: "acme/jira-card". */
  name: string;
  title?: string;
  description?: string;
  icon?: string;
  keywords?: string[];
  group?: string;
  /** Data schema version, for migrations. */
  version?: number;
  defaultData(): TData;
  /** Throw or return false to reject malformed data (e.g. from paste/import). */
  validate?(data: unknown): data is TData;
  migrate?(data: unknown, fromVersion: number): TData;
  render: BlockRenderer<TData>;
  serializer?: BlockSerializer<TData>;
  /** Slash triggers, e.g. ["/jira"]. Registered as slash commands. */
  commands?: string[];
  /** Defer mounting until the block scrolls into view. Default: true. */
  lazy?: boolean;
  /** Reserve height before mount to avoid layout shift. */
  estimatedHeight?: number;
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

export interface CommandDefinition<TArgs = unknown> {
  id: string;
  label?: string;
  run(editor: EditorInstance, args: TArgs): boolean | void;
  /** Reactive state for toolbars. Called inside an editor read. */
  isActive?(editor: EditorInstance, args?: TArgs): boolean;
  isEnabled?(editor: EditorInstance): boolean;
}

/* ------------------------------------------------------------------ */
/* UI contributions                                                    */
/* ------------------------------------------------------------------ */

export interface ToolbarChoice {
  id: string;
  label: string;
  command: string;
  args?: unknown;
  /** Short visual preview shown in the picker, e.g. "a. b. c." */
  preview?: string;
}

export interface ToolbarItem {
  id: string;
  label: string;
  icon?: string;
  /**
   * - "button" (default): runs `command`.
   * - "split": main part runs `command`; the arrow opens `choices` (e.g. list styles).
   * - "menu": the whole button opens `choices`.
   * - "select": a dropdown of `choices`; shows the current value from `value()`.
   * - "color": a palette; runs `command` with the picked CSS color (or null to remove).
   */
  type?: "button" | "split" | "menu" | "select" | "color";
  /** Command id to execute. */
  command: string;
  args?: unknown;
  choices?: ToolbarChoice[];
  /** For "select": id of the active choice (or "" for none/mixed). */
  value?(editor: EditorInstance): string;
  /** For "color": palette (CSS colors). Defaults to a 7×5 palette. */
  colors?: string[];
  /** Picker grid columns (for "split"/"menu" pickers with previews). */
  columns?: number;
  group?: string;
  order?: number;
  /** Displayed in tooltip; does not register the shortcut. */
  shortcut?: string;
}

/**
 * A floating toolbar shown next to an element while it applies, e.g. the
 * table toolbar under the current table (TinyMCE "context toolbars").
 */
export interface ContextToolbar {
  id: string;
  label: string;
  /** Show while this returns true (checked on selection/content changes). */
  when(editor: EditorInstance): boolean;
  /** Element to position against (e.g. the current <table>). */
  anchor(editor: EditorInstance): HTMLElement | null;
  items: ToolbarItem[];
  order?: number;
}

export interface SlashCommand {
  id: string;
  title: string;
  description?: string;
  icon?: string;
  group?: string;
  /** Primary trigger + aliases, without the leading slash: ["heading", "h1"]. */
  triggers: string[];
  keywords?: string[];
  run(editor: EditorInstance, query: string): void;
  when?(editor: EditorInstance): boolean;
}

export interface KeyboardShortcut {
  id?: string;
  /** "Mod-b", "Mod-Shift-7", "Alt-ArrowUp". Mod = Cmd on Apple, Ctrl elsewhere. */
  keys: string;
  command: string | ((editor: EditorInstance, event: KeyboardEvent) => boolean);
  args?: unknown;
}

export type MenuLocation = "context" | "block" | "toolbar-overflow" | (string & {});

export interface MenuItem {
  id: string;
  label: string;
  icon?: string;
  command?: string;
  args?: unknown;
  children?: MenuItem[];
  separator?: boolean;
  /** Shortcut hint shown in the menu (display only), e.g. "Mod-k". */
  shortcut?: string;
  /** Hide the item unless this returns true (evaluated when the menu opens). */
  when?(editor: EditorInstance): boolean;
  /** Show but disable the item unless this returns true. */
  isEnabled?(editor: EditorInstance): boolean;
}

export interface MenuDefinition {
  id: string;
  location: MenuLocation;
  items: MenuItem[];
  order?: number;
  /** Show this menu section only when it applies (e.g. caret inside a table). */
  when?(editor: EditorInstance): boolean;
}

/* ------------------------------------------------------------------ */
/* Theming                                                             */
/* ------------------------------------------------------------------ */

export type ThemeTokens = Record<string, string>;

export interface ThemeDefinition {
  name: string;
  colorScheme: "light" | "dark";
  /** Inherit tokens from another registered theme. */
  extends?: string;
  /** Token name → CSS value; emitted as `--ed-<token>`. */
  tokens: ThemeTokens;
}

/* ------------------------------------------------------------------ */
/* Plugins                                                             */
/* ------------------------------------------------------------------ */

export interface PluginContext {
  editor: EditorInstance;
  registerBlock<T extends BlockData>(def: BlockDefinition<T>): Dispose;
  registerCommand<A>(def: CommandDefinition<A>): Dispose;
  registerToolbarItem(item: ToolbarItem): Dispose;
  registerSlashCommand(cmd: SlashCommand): Dispose;
  registerKeyboardShortcut(shortcut: KeyboardShortcut): Dispose;
  registerMenu(menu: MenuDefinition): Dispose;
  registerContextToolbar(toolbar: ContextToolbar): Dispose;
  registerTheme(theme: ThemeDefinition): Dispose;
  registerFormat(provider: FormatProvider): Dispose;
  /** Escape hatch to the underlying engine. */
  lexical: LexicalEditor;
  /** Add a cleanup to run when the plugin is unloaded. */
  onDispose(fn: Dispose): void;
}

export interface EditorPlugin {
  /** Unique, namespaced: "@acme/editor-plugin-jira". */
  name: string;
  version?: string;
  /** Plugin names that must be loaded first. */
  dependencies?: string[];
  /**
   * Lexical nodes this plugin contributes. Nodes are fixed at engine
   * construction, so they must be declared statically, not inside setup().
   */
  nodes?: ReadonlyArray<Klass<LexicalNode> | LexicalNodeReplacement>;
  /** Lexical extensions to compose into the engine. */
  extensions?: AnyLexicalExtensionArgument[];
  setup?(ctx: PluginContext): void | Dispose;
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

export interface EditorOptions {
  namespace?: string;
  plugins?: EditorPlugin[];
  /** Initial content: an EditorDocument, or HTML/markdown/text via `initialFormat`. */
  initialContent?: EditorDocument | string;
  initialFormat?: DocumentFormat;
  editable?: boolean;
  /** Theme name; "auto" follows prefers-color-scheme. */
  theme?: string | "auto";
  /** Disable built-in feature sets. */
  features?: Partial<Record<BuiltinFeature, boolean>>;
  /** Accessible label for the editing surface. */
  ariaLabel?: string;
  placeholder?: string;
  /** Hard limits enforced on import and paste. */
  limits?: Partial<ContentLimits>;
  security?: SecurityOptions;
  onError?(error: Error): void;
}

export interface SecurityOptions {
  /** https hosts allowed in iframes, e.g. ["youtube-nocookie.com", "player.vimeo.com"]. */
  allowedEmbedHosts?: string[];
  /** Allow base64 raster images in pasted/imported HTML. Default false. */
  allowDataImages?: boolean;
}

export type BuiltinFeature =
  | "history"
  | "lists"
  | "checklists"
  | "links"
  | "code"
  | "tables"
  | "callouts"
  | "horizontalRule"
  | "tabIndentation"
  | "securePaste"
  | "lazyRendering";

export interface ContentLimits {
  /** Maximum characters accepted on import/paste. Default 5,000,000. */
  maxCharacters: number;
  /** Maximum nesting depth of nodes. Default 64. */
  maxDepth: number;
  /** Maximum number of nodes. Default 500,000. */
  maxNodes: number;
}

export interface EditorEvents {
  change: { document: () => EditorDocument };
  selectionChange: undefined;
  focus: undefined;
  blur: undefined;
  command: { id: string; durationMs: number };
  blockRegistered: { name: string };
  themeChange: { name: string };
  error: { error: Error };
  destroy: undefined;
}

export interface MetricSummary {
  p50: number;
  p95: number;
  max: number;
  samples: number;
}

export interface EditorMetrics {
  /** Rolling window (last 256) of synchronous command execution time, ms. */
  commands: MetricSummary;
  /** Rolling window of update-listener commit latency, ms. */
  updates: MetricSummary;
}

/* ------------------------------------------------------------------ */
/* Formats (import/export providers)                                   */
/* ------------------------------------------------------------------ */

/**
 * Serialization providers. Core ships json/html/text; @nemotron/markdown
 * contributes "markdown"; @nemotron/export contributes docx/pdf/etc.
 */
export interface FormatProvider {
  format: DocumentFormat | (string & {});
  mimeType?: string;
  export(editor: EditorInstance): string;
  /** Must call into a Lexical update itself. Input is untrusted. */
  import?(editor: EditorInstance, content: string): void;
}

/* ------------------------------------------------------------------ */
/* Slash menu state (headless; UI is pluggable)                        */
/* ------------------------------------------------------------------ */

export interface SlashMatch {
  command: SlashCommand;
  score: number;
}

export interface SlashState {
  open: boolean;
  query: string;
  items: SlashMatch[];
  activeIndex: number;
  /** Caret rectangle in viewport coordinates, for positioning. */
  anchorRect: { top: number; left: number; bottom: number; right: number } | null;
}

export interface SlashApi {
  getState(): SlashState;
  subscribe(fn: (state: SlashState) => void): Dispose;
  select(index?: number): void;
  move(delta: number): void;
  close(): void;
}

export interface EditorInstance {
  readonly lexical: LexicalEditor;
  readonly registry: RegistrySnapshot;

  mount(element: HTMLElement): Dispose;
  destroy(): void;
  focus(): void;

  isEditable(): boolean;
  setEditable(editable: boolean): void;

  /** Execute a registered command. Returns false if unknown or not handled. */
  exec<A = unknown>(commandId: string, args?: A): boolean;
  isActive(commandId: string, args?: unknown): boolean;

  getDocument(): EditorDocument;
  setDocument(doc: EditorDocument): void;
  export(format: DocumentFormat | (string & {})): string;
  import(content: string, format: DocumentFormat | (string & {})): void;

  blocks: BlockApi;
  theme: ThemeApi;
  slash: SlashApi;
  metrics(): EditorMetrics;

  on<K extends keyof EditorEvents>(event: K, handler: (payload: EditorEvents[K]) => void): Dispose;

  /** Runtime plugin loading (blocks/commands/UI only; nodes must be static). */
  use(plugin: EditorPlugin): Dispose;
}

export interface BlockApi {
  list(): BlockSummary[];
  insert(name: string, data?: BlockData, options?: { after?: string }): string;
  remove(id: string): boolean;
  move(id: string, toIndex: number): boolean;
  moveBy(id: string, delta: number): boolean;
  duplicate(id: string): string | null;
  getData(id: string): BlockData | null;
  setData(id: string, data: BlockData): boolean;
  definitions(): BlockDefinition[];
}

export interface ThemeApi {
  current(): string;
  set(name: string | "auto"): void;
  list(): ThemeDefinition[];
  /** Apply theme tokens to an element (e.g. the UI shell around the editor). */
  attach(element: HTMLElement): Dispose;
}

export interface RegistrySnapshot {
  blocks(): BlockDefinition[];
  commands(): CommandDefinition[];
  toolbar(): ToolbarItem[];
  slashCommands(): SlashCommand[];
  shortcuts(): KeyboardShortcut[];
  menus(location?: MenuLocation): MenuDefinition[];
  contextToolbars(): ContextToolbar[];
  themes(): ThemeDefinition[];
  formats(): FormatProvider[];
  /** Subscribe to any registry change (for UI re-rendering). */
  subscribe(fn: () => void): Dispose;
}
