# 0003 · One generic BlockNode for all SDK blocks

- Status: Accepted
- Date: 2026-11-24

## Context

Third parties must create custom blocks "without modifying core code", ideally with framework components, and possibly lazy-loaded after a document is open. Lexical requires node classes at engine construction.

## Decision

A single `BlockNode` (`type: "block"`) stores `blockType` + JSON `data`. A per-editor `BlockHost` maps `blockType` → `BlockDefinition.render` and mounts it into the decorator DOM.

## Consequences

- Blocks register at any time; placeholders upgrade live; unknown blocks round-trip losslessly.
- Block authors never touch Lexical APIs; framework adapters are ~40 lines.
- Blocks are atomic (contenteditable=false). Rich, nested editable content uses element nodes (e.g. `CalloutNode`) or a nested editor — documented trade-off.

## Alternatives considered

One Lexical class per block (dynamic class generation): requires engine rebuilds to add blocks and leaks Lexical into the SDK.
