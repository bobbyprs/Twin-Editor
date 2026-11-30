# Documentation

| #   | Document                                               | Covers                                                                                                   |
| --- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 01  | [Architecture](01-architecture.md)                     | Architecture diagram, principles, folder structure, monorepo layout, package structure, dependency rules |
| 02  | [Document model](02-document-model.md)                 | Envelope, blocks, IDs, migrations, formats, invariants                                                   |
| 03  | [Lexical integration](03-lexical-integration.md)       | Extension composition, generic BlockNode, block host, command bus, updates                               |
| 04  | [Plugin & Block SDK](04-plugin-sdk.md)                 | Plugin lifecycle, every `register*` API, custom blocks, framework blocks                                 |
| 05  | [Collaboration](05-collaboration.md)                   | Yjs binding, providers, presence, offline, versions, comments, server                                    |
| 06  | [Markdown](06-markdown.md)                             | Transformer pipeline, GFM, alerts, fences, shortcuts                                                     |
| 07  | [AI](07-ai.md)                                         | Provider contract, built-in providers, actions, proxy protocol, privacy                                  |
| 08  | [Security](08-security.md)                             | Threat model, sanitization, URL/CSS policy, CSP, validation, uploads                                     |
| 09  | [Theming & accessibility](09-theming-accessibility.md) | Tokens, runtime switching, WCAG 2.2 AA mapping, keyboard map                                             |
| 10  | [Performance](10-performance.md)                       | Budgets, lazy rendering, why not DOM virtualization, measurement                                         |
| 11  | [Public API](11-public-api.md)                         | `createEditor`, `EditorInstance`, events, TypeScript interfaces                                          |
| 12  | [Build, test & release](12-build-test-release.md)      | Toolchain, testing strategy, CI/CD, versioning                                                           |
| 13  | [Roadmap & implementation plan](13-roadmap.md)         | Feature matrix (done / partial / planned), phased plan to 1.0                                            |
| —   | [Architecture decision records](adr/)                  | Why the key choices were made                                                                            |

Project process: [CONTRIBUTING](../CONTRIBUTING.md) · [GOVERNANCE](../GOVERNANCE.md) · [SECURITY](../SECURITY.md) · [CODE OF CONDUCT](../CODE_OF_CONDUCT.md)
