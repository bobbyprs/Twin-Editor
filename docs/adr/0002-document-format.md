# 0002 · Versioned envelope around Lexical JSON

- Status: Accepted
- Date: 2026-11-24

## Context

Documents outlive library versions. We need a stable on-disk format without paying for a second serialization layer on every save.

## Decision

Persist `{ format: "editor-document", schemaVersion, content: SerializedEditorState, meta? }`. Forward migrations are registered per schema version. Newer-than-supported documents are rejected with an actionable error.

## Consequences

- Zero-cost serialization; migrations absorb engine changes.
- Third-party tools read plain JSON; block data is plain JSON under `data`.
- Our format is coupled to Lexical's JSON shape — acceptable because migrations decouple _versions_, and the shape is simple and documented.

## Alternatives considered

An independent block schema (Notion/Editor.js-style): cleaner for external tools, but doubles conversion cost and risks drift between two models.
