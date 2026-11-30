# @nemotron/core

Framework-agnostic, block-based rich text editor built on Lexical: plugin SDK, slash commands, tables, HTML fidelity, themes, security.

Part of **[Twin Editor](https://github.com/bobbyprs/Twin-Editor)**, an open-source (Apache-2.0), self-hostable, block-based rich text editor built on [Lexical](https://lexical.dev).

## Install

```sh
npm install @nemotron/core
```

## Usage

```ts
import { createEditor, createEditorUI } from "@nemotron/core";
import "@nemotron/core/styles.css";

const editor = createEditor({ placeholder: "Type / for commands…" });
createEditorUI(editor, document.querySelector("#app")!);
```

## Documentation

- [Architecture & guides](https://github.com/bobbyprs/Twin-Editor/tree/master/docs)
- [Plugin & Block SDK](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/04-plugin-sdk.md)
- [Public API](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/11-public-api.md)

> **Status:** `0.x` — APIs may change between minor versions. See the [roadmap](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/13-roadmap.md).

## License

[Apache-2.0](https://github.com/bobbyprs/Twin-Editor/blob/master/LICENSE)
