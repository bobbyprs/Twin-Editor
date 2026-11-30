# 0004 · Keep the full DOM; no virtualization; content-visibility only opt-in

- Status: Accepted (revised 2026-11-24 after browser measurements)
- Date: 2026-11-24

## Context

The brief asks for virtualized and lazy rendering of very large documents (1M+ characters, thousands of blocks). Classic virtualization removes off-screen nodes from the DOM. The first draft of this ADR made `content-visibility: auto` on top-level blocks the default.

## Measurements

Chromium (headless), 10,000 paragraphs ≈ 1M characters. Latency from keystroke to the next frame, including the frame wait (`apps/playground/e2e/perf.spec.ts`):

| Setup                                             | p50      | p95      |
| ------------------------------------------------- | -------- | -------- |
| Plain `contenteditable`, same DOM (browser floor) | 35–36 ms | 42–44 ms |
| Editor, no `content-visibility`                   | 40–45 ms | 48–57 ms |
| Editor **with** `content-visibility: auto`        | 58 ms    | 95 ms    |

On editable documents, `content-visibility` made typing slower: every mutation pays for the skipped-subtree bookkeeping. The editor's own work is about 5 ms per keystroke above the browser floor.

## Decision

- Keep every block in the DOM, with no windowing.
- **Do not** apply `content-visibility` by default. Offer it as an opt-in (`data-lazy-paint` on the root) for read-mostly views, where it does reduce initial paint.
- Keep **lazy mounting** of heavy SDK blocks (IntersectionObserver), since that is where the real cost sits (Mermaid, charts, embeds).
- Guard regressions with a CI test that compares editor overhead against the plain-contenteditable baseline (`< 16 ms`).

## Consequences

- Selection across blocks, IME, spellcheck, find-in-page, select-all/copy and screen readers all keep working.
- At 1M characters the browser's own contenteditable cost dominates. Beyond that scale, the next lever is an optional **paginated mode** (separate editors per section with a shared outline), not DOM windowing.

## Alternatives considered

- Windowed rendering (react-window style): breaks contenteditable semantics and accessibility. Rejected.
- `content-visibility` by default: measured slower for editing (above). Rejected as a default.
