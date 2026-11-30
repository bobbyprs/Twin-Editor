# @nemotron/ai

Provider-agnostic AI for Twin Editor: OpenAI, Azure, Anthropic Claude, Gemini, Ollama, LM Studio or your own proxy.

Part of **[Twin Editor](https://github.com/bobbyprs/Twin-Editor)**, an open-source (Apache-2.0), self-hostable, block-based rich text editor built on [Lexical](https://lexical.dev).

## Install

```sh
npm install @nemotron/ai @nemotron/core
```

## Usage

```ts
import { createEditor } from "@nemotron/core";
import { createAI, proxyProvider } from "@nemotron/ai";

const ai = createAI({ provider: proxyProvider({ url: "/api/ai" }) });
const editor = createEditor({ plugins: [ai.plugin] }); // try /rewrite, /summarize, /translate
```

## Documentation

- [Architecture & guides](https://github.com/bobbyprs/Twin-Editor/tree/master/docs)
- [Plugin & Block SDK](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/04-plugin-sdk.md)
- [Public API](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/11-public-api.md)

> **Status:** `0.x` — APIs may change between minor versions. See the [roadmap](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/13-roadmap.md).

## License

[Apache-2.0](https://github.com/bobbyprs/Twin-Editor/blob/master/LICENSE)
