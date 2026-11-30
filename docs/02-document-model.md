# 02 · Document model

## Canonical format: a versioned envelope

```ts
interface EditorDocument {
  format: "editor-document";
  schemaVersion: number; // our version, independent of Lexical
  content: SerializedEditorState; // Lexical JSON; root children = blocks
  meta?: Record<string, unknown>; // title, authors, language…
}
```

**Why wrap Lexical's JSON instead of inventing a schema?** ([ADR-0002](adr/0002-document-format.md))
A parallel schema doubles serialization cost on every save and invites drift. The envelope gives us what an independent schema would, namely a version we control and a place for migrations, at zero runtime cost. If Lexical ever changes its serialized shape, a migration in `registerDocumentMigration(fromVersion, fn)` absorbs it. Older editors refuse newer documents with a clear error instead of silently corrupting them.

## Blocks

**A block is a direct child of the root.** There are two kinds:

| Kind               | Implemented as                                                           | Editable content              | Examples                                                                         |
| ------------------ | ------------------------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------- |
| **Element blocks** | Lexical `ElementNode`s                                                   | Rich text inside              | paragraph, heading, quote, list, code, table, **callout**                        |
| **Atomic blocks**  | the generic `BlockNode` (`type: "block"`) with `blockType` + JSON `data` | Owned by the block's renderer | image, video, mermaid, kanban, chart, timeline, faq, ai-prompt, `acme/jira-card` |

```jsonc
{
  "type": "block",
  "version": 1,
  "blockType": "kanban",
  "data": { "columns": [{ "id": "a1", "title": "To do", "cards": [] }] },
  "$": { "blockId": "b_x7k2…" }
}
```

### Stable block IDs

Lexical node keys are per-session, so they can't be used as identifiers. Lexical's `BlockIdExtension` stores a persistent `blockId` in node state for every root child. It is preserved across save/load, copy/paste (re-generated on collision) and collaboration. `editor.blocks.*` addresses blocks only by these IDs, and comments, AI and the outline build on them.

### Each block is independently…

| Requirement  | Mechanism                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| addable      | `editor.blocks.insert(name, data?, { after? })`, slash commands, `block.insert` command              |
| removable    | `editor.blocks.remove(id)`, `ctx.remove()` inside renderers                                          |
| movable      | `editor.blocks.move(id, index)`, `moveBy(id, ±n)`, **Alt+Shift+↑/↓**, Kanban-style DnD inside blocks |
| serializable | `exportJSON` always. HTML/Markdown/text via `BlockSerializer`, with a fallback when absent           |
| extensible   | `registerBlock()` at any time, even after content has loaded (placeholders upgrade live)             |

## Invariants

1. **Unknown blocks are preserved.** A document containing `blockType: "acme/x"` opened in an editor without that plugin renders a placeholder and round-trips the data byte for byte.
2. **Block data is validated** by `BlockDefinition.validate` on insert, `setData`, renderer updates and markdown import. Invalid data is rejected rather than stored.
3. **All untrusted structure is checked** by `validateSerializedTree`, covering node types, nesting depth, node count and character count, before it reaches `setEditorState`.
4. **Formatting lives in Lexical's model:** text format bitmask plus allowlisted inline styles for font, size, color and background. Paragraph-level alignment, indent, direction and line-height live on element nodes.

## Formats

| Format                           | Import               | Export                   | Provider             |
| -------------------------------- | -------------------- | ------------------------ | -------------------- |
| JSON (`EditorDocument`)          | ✓ validated          | ✓                        | core                 |
| HTML                             | ✓ sanitized first    | ✓ sanitized again        | core                 |
| Plain text                       | ✓ (line → paragraph) | ✓                        | core                 |
| Markdown (GFM + alerts + fences) | ✓                    | ✓                        | `@nemotron/markdown` |
| Standalone HTML document         | —                    | ✓                        | `@nemotron/export`   |
| DOCX                             | —                    | ✓ (local, no service)    | `@nemotron/export`   |
| PDF                              | —                    | ✓ (browser print engine) | `@nemotron/export`   |

New formats plug in through `registerFormat({ format, export, import? })`.
