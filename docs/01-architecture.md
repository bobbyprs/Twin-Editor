# 01 · Architecture

## Design priorities

In order, when they conflict:

1. **Performance.** Interactions stay inside a frame. Big documents are a primary use case, not an edge case.
2. **Extensibility.** Anything built in could have been built as a plugin. The built-ins _are_ plugins of the same SDK.
3. **Open-source sustainability.** A small core, boring dependencies, permissive licensing, and governance that outlives any single company.
4. **Developer experience.** Typed APIs, one way to do each thing, helpful errors, zero required configuration.
5. **Long-term maintainability.** A versioned document format independent of the engine, ADRs, and semver discipline.

## Architecture diagram

```mermaid
flowchart TB
  subgraph Apps["Host applications"]
    R["React"]:::fw
    V["Vue"]:::fw
    S["Svelte"]:::fw
    A["Angular"]:::fw
    VJ["Vanilla / Web"]:::fw
  end

  subgraph Bindings["Framework bindings (thin, &lt;300 LOC each)"]
    BR["@nemotron/react"]
    BV["@nemotron/vue"]
    BS["@nemotron/svelte"]
    BA["@nemotron/angular"]
  end

  subgraph Core["@nemotron/core"]
    API["EditorInstance API<br/>exec · import/export · blocks · theme · slash · on()"]
    SDK["Plugin SDK<br/>PluginContext · registries · Dispose"]
    CMD["Command bus<br/>+ metrics"]
    BH["Block host<br/>lazy mount · incremental update · error isolation"]
    SL["Slash controller<br/>(headless)"]
    TH["Theme engine<br/>CSS variables via CSSOM"]
    SEC["Security<br/>sanitize · URL/CSS policy · validation · secure paste"]
    SER["Serialization<br/>envelope · migrations · json/html/text"]
    UI["Vanilla UI (optional)<br/>toolbar · slash menu · shell"]
  end

  subgraph Engine["Lexical 0.53 (Extension API)"]
    LX["EditorState · reconciler · selection · history"]
    LXE["RichText · List · CheckList · Link · Code · Table · HR · TabIndent · BlockId · Mark"]
  end

  subgraph Features["Feature packages (plugins)"]
    MD["@nemotron/markdown"]
    TB["@nemotron/tables"]
    ME["@nemotron/media"]
    BL["@nemotron/blocks"]
    AI["@nemotron/ai"]
    CO["@nemotron/collaboration"]
    CM["@nemotron/comments"]
    EX["@nemotron/export"]
  end

  subgraph External["Optional, self-hosted services"]
    WS["Yjs transport<br/>(y-websocket · Hocuspocus · BroadcastChannel)"]
    LLM["LLM<br/>(Ollama · LM Studio · OpenAI · Azure · Claude · Gemini · proxy)"]
    ST["Storage<br/>(uploads · versions · comments)"]
  end

  R --> BR --> API
  V --> BV --> API
  S --> BS --> API
  A --> BA --> API
  VJ --> API
  Features -- "PluginContext" --> SDK
  API --- SDK --- CMD
  SDK --> BH & SL & TH & SER
  SEC -. guards .- SER & BH
  Core --> Engine
  CO -.-> WS
  AI -.-> LLM
  ME & CM & CO -.-> ST
  classDef fw fill:#eef,stroke:#88a
```

**Reading the diagram.** Applications talk to `EditorInstance`, either directly or through a thin framework binding. Feature packages are ordinary plugins that see only `PluginContext`. Core owns every cross-cutting concern: security, serialization, theming and commands. Only core talks to Lexical. Dotted edges are optional: nothing requires a network.

## Layering rules (enforced in review)

1. **`@nemotron/core` depends only on Lexical and DOMPurify.** It never imports a feature package.
2. **Feature packages depend on core and their own third-party deps**, never on each other. Optional integrations go through registries. For example, markdown discovers image blocks through `editor.registry.blocks()` rather than importing `@nemotron/media`.
3. **Bindings depend on core plus their framework (as a peer)**, nothing else.
4. **Every runtime contribution is reversible.** Each `register*` returns a `Dispose`. No module-level side effects (`sideEffects: false`, except CSS).
5. **No global singletons.** Two editors on a page share nothing: registries, themes, the DOMPurify instance per window, and the block host per editor.

## Folder structure

```
.
├── apps/
│   └── playground/              # Vite demo app wired to every package (dev against sources)
├── packages/
│   ├── core/
│   │   ├── src/
│   │   │   ├── blocks/          # BlockNode (generic SDK node), CalloutNode, BlockHost
│   │   │   ├── commands/        # built-in commands, default slash/toolbar/shortcuts
│   │   │   ├── paste/           # secure paste pipeline
│   │   │   ├── security/        # sanitize, URL policy, structural validation
│   │   │   ├── serialization/   # document envelope + migrations, html/text formats
│   │   │   ├── slash/           # headless controller + fuzzy matcher
│   │   │   ├── theme/           # ThemeEngine, built-in themes, Lexical class map
│   │   │   ├── ui/              # optional vanilla toolbar, slash menu, shell
│   │   │   ├── editor.ts        # createEditor(): composition root
│   │   │   ├── sdk.ts           # definePlugin/defineBlock/register* helpers
│   │   │   └── types.ts         # the public contract (semver-stable)
│   │   ├── test/
│   │   └── styles.css           # static stylesheet consuming --ed-* tokens
│   ├── markdown/ tables/ media/ blocks/ ai/ collaboration/ comments/ export/
│   └── react/ vue/ svelte/ angular/
├── docs/                        # this documentation + ADRs
├── .github/                     # CI, release, templates, CODEOWNERS
├── biome.json  turbo.json  pnpm-workspace.yaml  tsconfig.base.json  vitest.shared.ts
└── LICENSE  NOTICE  CONTRIBUTING.md  GOVERNANCE.md  SECURITY.md  CODE_OF_CONDUCT.md
```

## Monorepo layout

| Concern           | Tool                              | Notes                                                                                      |
| ----------------- | --------------------------------- | ------------------------------------------------------------------------------------------ |
| Workspaces        | **pnpm** workspaces               | `workspace:*` protocol, strict lockfile, `allowBuilds` allowlist for install scripts       |
| Task graph        | **Turborepo**                     | `build` → `^build`; `typecheck`/`test` depend on upstream builds; local and remote caching |
| JS bundling       | **tsup** (esbuild)                | ESM-only, ES2022, sourcemaps, dependencies external, so apps tree-shake                    |
| Type declarations | **tsc 7** (`emitDeclarationOnly`) | Native TypeScript compiler. Angular builds with **ng-packagr** on a package-local TS 6     |
| Tests             | **Vitest** + jsdom                | Shared config aliases `@nemotron/*` to sources, so tests never run against a stale `dist`  |
| Lint/format       | **Biome**                         | Single fast tool. Recommended rules plus a11y                                              |
| Versioning        | **Changesets**                    | Fixed versioning across `@nemotron/*`                                                      |

## Package structure (every package)

```
packages/<name>/
├── src/index.ts            # the only public entry; everything else is internal
├── test/*.test.ts(x)
├── package.json            # "type": "module", "sideEffects": false, exports map
├── tsconfig.json           # typecheck (src + test, path-mapped to sibling sources)
├── tsconfig.build.json     # declaration emit (src only, resolves deps via node_modules)
├── tsup.config.ts          # ESM bundle
├── vitest.config.ts        # re-exports ../../vitest.shared.ts
└── styles.css              # (optional) static CSS consuming --ed-* tokens
```

## Dependency graph

```mermaid
flowchart LR
  core --> lexical["lexical + @lexical/*"]
  core --> dompurify
  markdown & tables & media & blocks & ai & comments & export & collaboration --> core
  collaboration --> yjs["yjs · y-protocols · y-indexeddb"]
  comments --> yjs
  export --> fflate
  react & vue & svelte & angular --> core
```
