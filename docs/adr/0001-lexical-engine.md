# 0001 · Lexical as the editing engine

- Status: Accepted
- Date: 2026-11-24

## Context

We need a fast, accessible, extensible engine with a clean model/view split and collaboration support. Candidates: ProseMirror, Slate, Lexical, a custom engine.

## Decision

Use **Lexical** (MIT, Meta), currently 0.53, composed via its Extension API.

## Consequences

- Immutable `EditorState` with incremental DOM reconciliation; small core; first-party Yjs binding, tables, lists, markdown, marks.
- Lexical is still 0.x: we isolate it behind `@nemotron/core` so upgrades touch one package, and version our own document format (ADR-0002).
- Node classes are fixed at construction, which motivates ADR-0003.

## Alternatives considered

- **ProseMirror**: excellent and battle-tested; schema-first model is powerful but steeper for plugin authors; we prefer Lexical's node classes + commands for DX.
- **Slate**: React-coupled; we need framework-agnostic.
- **Custom engine**: a decade of contenteditable edge cases (IME, selection, Android) is not where we should spend our budget.
