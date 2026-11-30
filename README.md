# Editor

**An open-source, block-based rich text editor framework built on [Lexical](https://lexical.dev).**
Apache-2.0. Self-hostable. Framework-agnostic. No paid tiers and no cloud dependency: every feature works offline and on your own servers.

```ts
import { createEditor, createEditorUI } from "@nemotron/core";
import { markdownPlugin } from "@nemotron/markdown";
import { tablesPlugin } from "@nemotron/tables";
import "@nemotron/core/styles.css";

const editor = createEditor({ plugins: [markdownPlugin(), tablesPlugin()] });
createEditorUI(editor, document.querySelector("#app")!);
editor.import("# Hello\n\nType **/** for blocks.", "markdown");
```

## Why another editor?

|                   | This project                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **License**       | Apache-2.0, every feature included. No "premium" plugins.                                                                                                    |
| **Engine**        | Lexical 0.53 (Meta), composed through its Extension API. Immutable state, fast reconciliation.                                                               |
| **Blocks**        | Notion-style. One generic `BlockNode` hosts any SDK block, so third parties never subclass engine nodes.                                                     |
| **Extensibility** | One `PluginContext` registers blocks, commands, toolbar items, slash commands, shortcuts, menus, themes and formats. Every registration returns a `Dispose`. |
| **Collaboration** | Yjs CRDT, offline-first. Any transport works: WebSocket, BroadcastChannel, WebRTC, or your own.                                                              |
| **AI**            | Provider-agnostic: OpenAI, Azure, Anthropic, Gemini, Ollama, LM Studio, or any OpenAI-compatible or self-hosted proxy.                                       |
| **Security**      | Sanitized in and out (dedicated DOMPurify instance plus URL and CSS policies). CSP-compatible: no `eval`, no injected `<style>`.                             |
| **Frameworks**    | React, Vue, Svelte, Angular, or vanilla. Each binding is under 300 lines over the same core.                                                                 |

## Packages

| Package                                                                                                                   | What it does                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [`@nemotron/core`](packages/core)                                                                                         | Engine wiring, document model, plugin SDK, commands, slash menu, theming, security, vanilla UI |
| [`@nemotron/markdown`](packages/markdown)                                                                                 | Import/export, live shortcuts, GFM tables, task lists, GitHub alerts, fenced blocks            |
| [`@nemotron/tables`](packages/tables)                                                                                     | Formulas, Excel/Sheets paste, sort, filter, freeze, merge/split, resizing                      |
| [`@nemotron/media`](packages/media)                                                                                       | Image/video/audio blocks, upload adapters, compression, crop/rotate, safe embeds               |
| [`@nemotron/blocks`](packages/blocks)                                                                                     | Mermaid, Kanban, Timeline, Chart, FAQ                                                          |
| [`@nemotron/ai`](packages/ai)                                                                                             | Providers, 8 writing actions, AI prompt block, redaction hook                                  |
| [`@nemotron/collaboration`](packages/collaboration)                                                                       | Yjs binding, presence, cursors, offline persistence, version history                           |
| [`@nemotron/comments`](packages/comments)                                                                                 | Threads anchored to text, suggestions (accept/reject), real-time store                         |
| [`@nemotron/export`](packages/export)                                                                                     | DOCX (generated locally), PDF via print, standalone HTML, downloads                            |
| [`@nemotron/react`](packages/react) · [`vue`](packages/vue) · [`svelte`](packages/svelte) · [`angular`](packages/angular) | Framework bindings and framework components as blocks                                          |

## Getting started (contributors)

```sh
pnpm install
pnpm build        # turbo: all packages
pnpm test         # vitest (jsdom) in every package
pnpm typecheck
pnpm lint         # biome
pnpm playground   # http://localhost:5173. Add ?collab to the URL and open two tabs.
```

Requirements: Node ≥ 20 and pnpm ≥ 10.

## Documentation

Start with **[docs/README.md](docs/README.md)**. It covers the architecture, document model, Lexical integration, plugin SDK, collaboration, markdown, AI, security, theming and accessibility, performance, public API, build/test/release, and the roadmap.

## Project status

`0.x`, pre-release. The [roadmap](docs/13-roadmap.md) has an honest feature matrix of what is implemented, what is partial and what is planned.

## License

[Apache-2.0](LICENSE). See [NOTICE](NOTICE).
