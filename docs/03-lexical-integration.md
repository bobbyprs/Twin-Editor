# 03 · Lexical integration

## Composition with the Extension API

`createEditor()` (in `packages/core/src/editor.ts`) is the composition root. It builds the engine with `buildEditorFromExtensions`, Lexical 0.53's forward path, instead of hand-registering plugins:

```ts
buildEditorFromExtensions(
  defineExtension({
    name: "@nemotron/core",
    theme: lexicalThemeClasses, // stable ed-* class names
    nodes: [BlockNode, CalloutNode, ...pluginNodes],
    dependencies: [
      RichTextExtension,
      BlockIdExtension,
      HistoryExtension,
      ListExtension,
      CheckListExtension,
      configExtension(LinkExtension, { validateUrl: (url) => sanitizeUrl(url) !== null }),
      CodeExtension,
      configExtension(TableExtension, {
        hasCellMerge: true,
        hasCellBackgroundColor: true,
        hasTabHandler: true,
        hasHorizontalScroll: true,
      }),
      HorizontalRuleExtension,
      TabIndentationExtension,
      ...pluginExtensions, // e.g. MarkExtension from @nemotron/comments
    ],
  }),
);
```

Each built-in feature can be switched off with `features: { tables: false, … }`.

## Two phases: static and dynamic contributions

Lexical fixes the set of node classes when the engine is built. So the SDK separates contributions into two kinds:

| Phase                     | What                                                                | How                                                                                    |
| ------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Static** (before build) | Lexical node classes, Lexical extensions                            | `EditorPlugin.nodes`, `EditorPlugin.extensions`, passed to `createEditor({ plugins })` |
| **Dynamic** (any time)    | blocks, commands, toolbar, slash, shortcuts, menus, themes, formats | `PluginContext.register*` or `editor.use(plugin)` at runtime                           |

The **generic `BlockNode`** is what makes blocks dynamic ([ADR-0003](adr/0003-generic-block-node.md)). Every SDK block is the same Lexical node type, distinguished by `blockType`, so blocks can be lazy-loaded, registered after content is open, and authored without touching Lexical. If you try to add nodes at runtime, `editor.use()` throws an explanatory error.

## Block host

`BlockHost` (`blocks/block-host.ts`) bridges Lexical decorators to framework-agnostic renderers:

1. It subscribes to `registerDecoratorListener`. For each `BlockNode` key it finds the DOM host (`getElementByKey`).
2. **Lazy mount.** An `IntersectionObserver` with a 400px margin defers `render()` until the block is near the viewport. `estimatedHeight` reserves space to avoid layout shift.
3. **Incremental update.** When a node's data changes, Lexical produces a new decoration. The host calls `view.update(data)` if the renderer supports it, otherwise it remounts.
4. **Isolation.** Renderer exceptions are caught and replaced with an inline `role="alert"` notice. The editor keeps working and the data is untouched.
5. `ctx.update()` runs a Lexical update (undoable, validated, collaborative). `ctx.remove()` removes the node.

Block containers are `contenteditable=false`. Inputs inside them stop keyboard propagation (the `isolate()` helper), so editor shortcuts don't fire while typing in a block's own form fields.

## Commands

Two layers:

- **Lexical commands** (`FORMAT_TEXT_COMMAND`, `INSERT_TABLE_COMMAND`, …) are engine-level events with priorities.
- **Editor commands** are string IDs in a registry (`format.bold`, `block.heading`, `table.sort`, `ai.rewrite`). They are what toolbars, menus, shortcuts, slash commands and remote automation call through `editor.exec(id, args)`. Each command has an optional `isActive(editor, args)` and `isEnabled(editor)`. Timing goes into `editor.metrics()`.

The built-in commands live in `commands/builtin.ts` and are registered exactly as a third-party plugin's would be.

## Priority map (who handles what first)

| Command                           | Priority | Handler                                                                                                          |
| --------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------- |
| `PASTE_COMMAND`                   | CRITICAL | `@nemotron/tables` grid paste (only when caret is in a table), `@nemotron/media` auto-embed (only on empty line) |
| `PASTE_COMMAND`                   | HIGH     | core secure paste (sanitize → validate → `$insertDataTransferForRichText`)                                       |
| `KEY_*` (arrows/enter/tab/escape) | HIGH     | slash controller while its menu is open                                                                          |
| `KEY_DOWN_COMMAND`                | NORMAL   | shortcut registry                                                                                                |
| `UNDO/REDO`                       | LOW      | Yjs undo manager while collaborating, before `HistoryExtension`                                                  |

## Reads, updates and flushing

Public reads (`export`, `blocks.list`, `getDocument`) use `editor.read()`, which force-commits pending updates. That's why `exec()` followed by `export()` is consistent. Internal listeners use non-flushing reads to avoid re-entrancy. `blocks.*` mutations use `{ discrete: true }`, so the change is committed when the call returns.
