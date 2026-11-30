# 11 · Public API

The complete, semver-stable TypeScript contract is [`packages/core/src/types.ts`](../packages/core/src/types.ts). Anything not exported from a package's `index` is internal.

## `createEditor(options?)`

```ts
interface EditorOptions {
  namespace?: string;
  plugins?: EditorPlugin[];
  initialContent?: EditorDocument | string;
  initialFormat?: "json" | "html" | "markdown" | "text";
  editable?: boolean;
  theme?: string | "auto";
  features?: Partial<
    Record<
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
      | "lazyRendering",
      boolean
    >
  >;
  ariaLabel?: string;
  placeholder?: string;
  limits?: Partial<{ maxCharacters: number; maxDepth: number; maxNodes: number }>;
  security?: { allowedEmbedHosts?: string[]; allowDataImages?: boolean };
  onError?(error: Error): void;
}
```

## `EditorInstance`

```ts
interface EditorInstance {
  readonly lexical: LexicalEditor; // escape hatch
  readonly registry: RegistrySnapshot; // blocks() commands() toolbar() slashCommands() shortcuts() menus() themes() formats() subscribe()

  mount(el: HTMLElement): Dispose; // editable surface
  destroy(): void;
  focus(): void;
  isEditable(): boolean;
  setEditable(v: boolean): void;

  exec(commandId: string, args?: unknown): boolean;
  isActive(commandId: string, args?: unknown): boolean;

  getDocument(): EditorDocument;
  setDocument(doc: EditorDocument): void; // validated
  export(format): string;
  import(content: string, format): void; // sanitized

  blocks: { list; insert; remove; move; moveBy; duplicate; getData; setData; definitions };
  theme: { current; set; list; attach };
  slash: { getState; subscribe; select; move; close };
  metrics(): EditorMetrics;

  on(event, handler): Dispose; // change · selectionChange · focus · blur · command · blockRegistered · themeChange · error · destroy
  use(plugin: EditorPlugin): Dispose; // runtime plugins (no new nodes)
}
```

## Built-in command IDs

| Group         | IDs                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inline        | `format.bold italic underline strikethrough code superscript subscript highlight clear` · `format.fontFamily fontSize color backgroundColor` (arg: CSS value or `null`)                                   |
| Paragraph     | `paragraph.align` (`left/center/right/justify/start/end`) · `paragraph.lineHeight` · `paragraph.indent/outdent` · `paragraph.direction` (`ltr/rtl/null`)                                                  |
| Blocks        | `block.paragraph` · `block.heading` (1–6) · `block.quote` · `block.code` (lang?) · `block.callout` (variant) · `block.insert` · `block.moveUp/moveDown`                                                   |
| Lists         | `list.bullet` · `list.number` · `list.check` (toggle)                                                                                                                                                     |
| Other         | `history.undo/redo` · `link.toggle` (url / null) · `table.insert` · `insert.divider`                                                                                                                      |
| Tables plugin | `table.insertRowAbove/Below insertColumnLeft/Right deleteRow/Column/Table mergeCells splitCell freezeColumns freezeRows toggleStriping toggleHeaderRow sort filter clearFilter resizeColumn setRowHeight` |
| AI plugin     | `ai.rewrite improve fixgrammar shorten expand summarize explain translate cancel`                                                                                                                         |
| Media         | `media.insertImage insertVideo uploadFiles`                                                                                                                                                               |
| Comments      | `comments.add resolve` · `suggestions.accept reject`                                                                                                                                                      |
| Export        | `export.pdf docx markdown html html-document json text`                                                                                                                                                   |

## Framework bindings

| Package             | Entry points                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `@nemotron/react`   | `useEditor`, `<EditorProvider>`, `<EditorContent>`, `<Toolbar>`, `<SlashMenu>`, `<Editor>`, `useEditorState`, `useSlashState`, `reactBlock` |
| `@nemotron/vue`     | `useEditor`, `useEditorState`, `<EditorContent>`, `<Editor>` (emits `ready`/`change`), `vueBlock`                                           |
| `@nemotron/svelte`  | `use:editor` action, `editorState()` store, `svelteBlock`                                                                                   |
| `@nemotron/angular` | `<rte-editor>` (standalone, OnPush, runs outside the zone), `[rteEditor]` directive, `angularBlock`                                         |

All bindings re-export `@nemotron/core`, so apps need a single import.

## Stability policy

- `0.x`: breaking changes allowed in minors, always with a changeset and migration notes.
- From `1.0`: semver. Deprecations last at least one minor with a runtime warning. Document-schema changes always ship a migration.
