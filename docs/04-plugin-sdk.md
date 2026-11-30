# 04 · Plugin & Block SDK

## A plugin

```ts
import { definePlugin } from "@nemotron/core";

export const wordGoal = (goal = 500) =>
  definePlugin({
    name: "@acme/editor-word-goal", // package-style, unique
    version: "1.0.0",
    dependencies: ["@nemotron/markdown"], // loaded first, cycle-checked
    nodes: [], // static Lexical nodes (optional)
    extensions: [], // static Lexical extensions (optional)
    setup(ctx) {
      ctx.registerCommand({ id: "goal.check", run: (e) => e.export("text").split(/\s+/).length >= goal });
      ctx.registerToolbarItem({ id: "goal", label: "Goal", command: "goal.check", group: "acme" });
      ctx.registerKeyboardShortcut({ keys: "Mod-Shift-g", command: "goal.check" });
      const off = ctx.editor.on("change", () => {
        /* … */
      });
      return off; // or ctx.onDispose(off)
    },
  });
```

**Lifecycle.** `createEditor({ plugins })` topologically sorts plugins, builds the engine with their static nodes and extensions, then runs `setup()` in dependency order. Everything registered through `ctx` is tracked and reversed when the plugin is disposed (`editor.use()` returns the disposer) or when the editor is destroyed. A plugin whose `setup` throws is rolled back completely, and the error names the plugin.

## The `PluginContext` API

| Method                        | Registers                                                                       | Notes                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `registerBlock(def)`          | an atomic block                                                                 | Also registers each `def.commands` entry as a slash command                  |
| `registerCommand(def)`        | `{ id, run, isActive?, isEnabled? }`                                            | Invoked through `editor.exec(id, args)`                                      |
| `registerToolbarItem(item)`   | `{ id, label, command, args?, group?, order?, shortcut? }`                      | Rendered by any toolbar UI                                                   |
| `registerSlashCommand(cmd)`   | `{ id, title, triggers, keywords?, group?, run, when? }`                        | Fuzzy-ranked, keyboard-navigable                                             |
| `registerKeyboardShortcut(s)` | `{ keys: "Mod-Shift-x", command, args? }`                                       | `Mod` = ⌘ on Apple, Ctrl elsewhere. Layout-independent digit/letter fallback |
| `registerMenu(menu)`          | `{ id, location: "context" \| "block" \| "toolbar-overflow" \| string, items }` | Nested items and separators                                                  |
| `registerTheme(theme)`        | `{ name, colorScheme, extends?, tokens }`                                       | Inheritance chains, cycle detection                                          |
| `registerFormat(provider)`    | `{ format, mimeType?, export, import? }`                                        | Powers `editor.export/import`                                                |
| `onDispose(fn)`               | cleanup                                                                         |                                                                              |
| `editor`, `lexical`           | escape hatches                                                                  | `lexical` is the raw `LexicalEditor`                                         |

The same functions exist as imperative helpers for apps: `registerBlock(editor, def)`, `registerSlashCommand(editor, cmd)`, … `registerNode(...nodes)` returns a plugin to pass to `createEditor`, because nodes are static.

Duplicate IDs throw `DuplicateRegistrationError` with a namespacing hint. Registries are ordered (`order`), cached, and observable (`editor.registry.subscribe`).

## Custom Block SDK

```ts
import { defineBlock, registerBlock } from "@nemotron/core";

interface JiraData {
  key: string;
  summary?: string;
}

export const jiraCard = defineBlock<JiraData>({
  name: "acme/jira-card", // namespaced
  title: "Jira issue",
  icon: "ticket",
  commands: ["/jira"],
  keywords: ["issue", "ticket"],
  version: 1,
  defaultData: () => ({ key: "" }),
  validate: (d): d is JiraData => typeof (d as JiraData).key === "string",
  lazy: true, // default: mount when scrolled into view
  estimatedHeight: 96,
  render({ container, data, update, editable }) {
    const input = document.createElement("input");
    input.value = data.key;
    input.disabled = !editable;
    input.onchange = () => update({ key: input.value });
    container.append(input);
    return {
      update(next) {
        if (document.activeElement !== input) input.value = next.key;
      },
      destroy() {},
    };
  },
  serializer: {
    toHTML: (d) => `<a href="https://jira.example.com/browse/${encodeURIComponent(d.key)}">${d.key}</a>`, // sanitized by core
    toMarkdown: (d) => `[${d.key}](https://jira.example.com/browse/${d.key})`,
    toPlainText: (d) => d.key,
    // fence: "jira", fromMarkdown: (body) => ({ key: body.trim() }),
  },
});

registerBlock(editor, jiraCard);
```

### Framework components as blocks

The example from the brief (`component: JiraCard`) works through each binding:

```tsx
// React
import { reactBlock } from "@nemotron/react";
registerBlock(
  editor,
  reactBlock({
    name: "jira-card",
    icon: "ticket",
    commands: ["/jira"],
    defaultData: () => ({ key: "" }),
    serializer: customSerializer,
    component: JiraCard,
  }),
);
// JiraCard receives { data, update, remove, editable, blockId, editor }
```

| Framework | Adapter                               | Props reactivity                         |
| --------- | ------------------------------------- | ---------------------------------------- |
| React     | `reactBlock({ component })`           | re-render on `update`                    |
| Vue       | `vueBlock({ component })`             | `shallowReactive` props                  |
| Svelte 5  | `svelteBlock({ component })`          | `data` is a readable store (`$data`)     |
| Angular   | `angularBlock({ component }, appRef)` | `setInput("data", …)` + change detection |

### Block authoring rules

- Render **only** inside `container`. Never touch the editor DOM outside it.
- Persist through `update()`. Local UI state (hover, open panels) stays in the renderer.
- Make `update()` cheap. Keep focus while the user is typing in your inputs.
- Never `innerHTML` user data. `serializer.toHTML` output is sanitized anyway, but escape what you interpolate.
- Keyboard first: every pointer interaction needs a keyboard equivalent (see the Kanban move buttons and the image resize handle).

## Toolbar items & context toolbars

Toolbar items are data; the built-in renderer (vanilla and React) supports five kinds:

| `type`             | Renders                                                                         | Example                             |
| ------------------ | ------------------------------------------------------------------------------- | ----------------------------------- |
| `button` (default) | icon button, `aria-pressed` from the command's `isActive`                       | Bold                                |
| `split`            | main action + arrow opening `choices` (grid when `columns` > 1, with `preview`) | Numbered list ▾ 1. a. α. i. A. I.   |
| `menu`             | button opening `choices`                                                        | —                                   |
| `select`           | dropdown showing the current `value()`                                          | Paragraph / Heading 1–6, font, size |
| `color`            | last-color button + palette (`colors`), "Remove color", custom picker           | Text / background color             |

Items that don't fit move into the "…" overflow drawer automatically. Alt+F10 focuses the toolbar.

**Context toolbars** float next to an element while they apply (TinyMCE's table toolbar):

```ts
ctx.registerContextToolbar({
  id: "acme.card",
  label: "Card",
  when: (e) => e.isActive("acme.inCard"),
  anchor: (e) => document.querySelector(".acme-card.is-active"),
  items: [{ id: "edit", label: "Edit card", icon: "link", command: "acme.editCard" }],
});
```

`@nemotron/tables` registers the table toolbar (Table properties, Delete table, Insert row before/after, Delete row, Insert column before/after, Delete column). Ctrl+F9 focuses the active context toolbar.

## Context menu contributions

The right-click menu is assembled from every `registerMenu({ location: "context" })`. Sections appear when their `when()` passes; items can nest (`children`), hide (`when`) or disable (`isEnabled`, or the command's own `isEnabled`):

```ts
ctx.registerMenu({
  id: "acme.jira",
  location: "context",
  order: 20,
  when: (e) => e.isActive("acme.inIssue"),
  items: [{ id: "open", label: "Open in Jira", command: "acme.openIssue", shortcut: "Mod-Shift-j" }],
});
```

Built in: Link…/Open/Remove link, Image…/Remove image (core) and Cell ▸ / Row ▸ / Column ▸ / Table properties… / Delete table (`@nemotron/tables`). Dialogs use the exported `openDialog()` helper (accessible modal form).

## Headless UI contracts

Core exposes UI state without rendering, so any design system can render it:

- `editor.registry.toolbar() / commands() / menus(location)` plus `editor.isActive(id, args)`
- `editor.slash.getState()`, `subscribe()`, `move()`, `select()`, `close()`
- The `createEditorUI()`, `createToolbar()` and `createSlashMenu()` vanilla renderers are optional and tree-shaken when unused.
