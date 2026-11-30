# Architecture Decision Records

Short documents explaining _why_. New ADRs are proposed in a PR using `template.md`, and become **Accepted** when a maintainer of the affected area approves them (core ADRs need a TSC vote; see GOVERNANCE.md).

| #                                     | Decision                                                                 | Status             |
| ------------------------------------- | ------------------------------------------------------------------------ | ------------------ |
| [0001](0001-lexical-engine.md)        | Lexical as the editing engine                                            | Accepted           |
| [0002](0002-document-format.md)       | Versioned envelope around Lexical JSON                                   | Accepted           |
| [0003](0003-generic-block-node.md)    | One generic `BlockNode` for all SDK blocks                               | Accepted           |
| [0004](0004-no-dom-virtualization.md) | Full DOM, no virtualization; `content-visibility` opt-in only (measured) | Accepted (revised) |
| [0005](0005-yjs-collaboration.md)     | Yjs, transport-agnostic and offline-first                                | Accepted           |
