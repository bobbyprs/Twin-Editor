# 06 · Markdown

Markdown is a first-class format, not a lossy afterthought. `@nemotron/markdown` builds on `@lexical/markdown` and adds the pieces real documents need.

```ts
const editor = createEditor({ plugins: [markdownPlugin()] });
editor.import(md, "markdown");
editor.export("markdown");
markdownToHtml(md);
htmlToMarkdown(html); // headless helpers
```

## Transformer pipeline (ordered: specific before generic)

| #   | Transformer         | Markdown                                                                       | Editor                                                                                        |
| --- | ------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 1   | user `transformers` | anything                                                                       | anything                                                                                      |
| 2   | **Callout**         | `> [!WARNING]` (GitHub alerts)                                                 | `CalloutNode` (NOTE/TIP/IMPORTANT/WARNING/CAUTION ⇄ note/tip/info/warning/alert)              |
| 3   | **Block fence**     | ` ```block:<name>` + JSON, or a custom fence such as ` ```mermaid`             | `BlockNode` with that block's `fromMarkdown` / `toMarkdown`                                   |
| 4   | **GFM table**       | `\| a \| b \|` + divider row, escaped pipes, `<br>` in cells                   | `TableNode` (header row, inline formatting per cell)                                          |
| 5   | **Image**           | `![alt](src "caption")`                                                        | `image` block, _if registered_ (discovered through the registry, no hard dependency on media) |
| 6   | **HR**              | `---` `***` `___`                                                              | `HorizontalRuleNode`                                                                          |
| 7   | **Check list**      | `- [ ]` / `- [x]`                                                              | check list                                                                                    |
| 8   | Lexical built-ins   | headings, quotes, lists, code fences, bold/italic/strike/code/highlight, links |                                                                                               |

Unknown fences fall through to the code-block transformer, so ` ```ts ` stays code.

## Live shortcuts

`registerMarkdownShortcuts` uses the same transformer list. That means `# `, `- `, `1. `, `> `, `[] `, ` ``` `, `---`, `**bold**`, `*italic*`, `` `code` `` and `~~strike~~` all work while typing. Disable with `markdownPlugin({ shortcuts: false })`.

## Guarantees and limits

- **Round-trip tests** cover headings, emphasis, lists, quotes, code, task lists, HR, alerts, tables, fenced blocks, custom fences and images (`packages/markdown/test`).
- Markdown cannot express everything: colors, fonts, alignment, merged cells and comments are dropped on export. Use JSON for lossless storage and markdown for interchange.
- Imported markdown passes through the same validation as any other import. Link URLs are policy-checked by the Link extension's `validateUrl`.
