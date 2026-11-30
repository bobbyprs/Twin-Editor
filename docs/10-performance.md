# 10 · Performance

## Budgets

| Metric                    | Budget                                                    | How it's enforced                                                                                          |
| ------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Command execution         | < 50 ms p95                                               | `editor.metrics().commands` (rolling window of 256). Exposed in the playground. Asserted in the scale test |
| Editor work per keystroke | < 16 ms over a plain `contenteditable` with the same DOM  | `apps/playground/e2e/perf.spec.ts` (measured: **≈ 5 ms** at 1M chars / 10k blocks)                         |
| Documents                 | > 1,000,000 characters, thousands of blocks               | `core/test/editor.test.ts › scale` imports 1M+ chars / 10k blocks and runs a command                       |
| Bundle                    | core ≤ 30 KB gzip (Lexical external); budgets per package | `pnpm size` (scripts/check-size.mjs) in CI                                                                 |

## Strategy

1. **Lexical's reconciler is already incremental.** It diffs immutable states and touches only dirty DOM nodes. We never re-render the document.
2. **Full DOM, no virtualization** ([ADR-0004](adr/0004-no-dom-virtualization.md)). Removing nodes from the DOM breaks contenteditable selection, IME, spellcheck, find-in-page and screen readers. `content-visibility: auto` is **opt-in** (`data-lazy-paint`) for read-mostly views, because measurements showed it _slows_ typing in large editable documents.
3. **Lazy block mounting.** Heavy blocks (Mermaid, charts, embeds) render only when within 400px of the viewport. Mermaid's ~1 MB library loads only on first use.
4. **Cheap observers.** Table decoration runs only for tables in `dirtyElements`. The comments overlay scans only on update. Registry `values()` is cached between mutations. `useEditorState` (React) re-renders only when the selected value changes.
5. **Discrete only when needed.** API mutations are discrete (synchronous commit). User typing stays batched.
6. **Linear-time imports.** Text import is O(n). Validation is iterative.

## Measuring

```ts
editor.on("command", ({ id, durationMs }) => durationMs > 50 && console.warn(id, durationMs));
editor.metrics(); // { commands: { p50, p95, max, samples }, updates: { … } }
```

The jsdom scale test checks _model_ cost with loose bounds, which suits CI. Frame-level budgets are measured in real Chromium by the Playwright suite. Latency from keystroke to the next frame is compared against a plain `contenteditable` with identical DOM, so machine speed cancels out.

### Latest measurement (headless Chromium, 10k paragraphs ≈ 1M chars)

|                                                        | p50        | p95     |
| ------------------------------------------------------ | ---------- | ------- |
| Plain contenteditable (floor, includes the frame wait) | 35.0 ms    | 43.7 ms |
| Editor (all playground plugins loaded)                 | 40.0 ms    | 57.0 ms |
| **Editor overhead**                                    | **≈ 5 ms** |         |
| Import 1M chars                                        | 395 ms     |         |
| Command p95                                            | 0.2 ms     |         |

The finding that shaped the code: `@nemotron/comments` originally walked the whole tree on every update. It now keeps an incremental index of marks (dirty nodes plus pruning).
