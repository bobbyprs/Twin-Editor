# @nemotron/media

Image, video and audio blocks for Twin Editor: uploads, compression, crop/rotate, safe YouTube/Vimeo embeds.

Part of **[Twin Editor](https://github.com/bobbyprs/Twin-Editor)**, an open-source (Apache-2.0), self-hostable, block-based rich text editor built on [Lexical](https://lexical.dev).

## Install

```sh
npm install @nemotron/media @nemotron/core
```

## Usage

```ts
import { createEditor } from "@nemotron/core";
import { embedHosts, mediaPlugin } from "@nemotron/media";
import "@nemotron/media/styles.css";

const editor = createEditor({ plugins: [mediaPlugin()], security: { allowedEmbedHosts: embedHosts() } });
```

## Documentation

- [Architecture & guides](https://github.com/bobbyprs/Twin-Editor/tree/master/docs)
- [Plugin & Block SDK](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/04-plugin-sdk.md)
- [Public API](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/11-public-api.md)

> **Status:** `0.x` — APIs may change between minor versions. See the [roadmap](https://github.com/bobbyprs/Twin-Editor/blob/master/docs/13-roadmap.md).

## License

[Apache-2.0](https://github.com/bobbyprs/Twin-Editor/blob/master/LICENSE)
