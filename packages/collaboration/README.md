# @nemotron/collaboration

Offline-first real-time collaboration for Twin Editor (Yjs): presence, cursors, IndexedDB, version history.

Part of **[Twin Editor](https://github.com/bobbyprs/Twin-Editor)**, an open-source (Apache-2.0), self-hostable, block-based rich text editor built on [Lexical](https://lexical.dev).

## Install

```sh
npm install @nemotron/collaboration @nemotron/core
```

## Usage

```ts
import { createEditor } from "@nemotron/core";
import { collaborativeEditorOptions, createCollaboration } from "@nemotron/collaboration";

const session = createCollaboration({ id: "doc-1", user: { name: "Ada", color: "#0366d6" } });
const editor = createEditor({ ...collaborativeEditorOptions, plugins: [session.plugin] });
```

## Documentation

- [Architecture & guides](https://github.com/bobbyprs/Twin-Editor/tree/master/docs)
- [Plugin & Block SDK](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/04-plugin-sdk.md)
- [Public API](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/11-public-api.md)

> **Status:** `0.x` — APIs may change between minor versions. See the [roadmap](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/13-roadmap.md).

## License

[Apache-2.0](https://github.com/bobbyprs/Twin-Editor/blob/master/LICENSE)
