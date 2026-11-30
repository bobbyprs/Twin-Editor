# 12 · Build, test & release

## Build system

```
pnpm build  →  turbo run build  →  per package:  tsup (ESM bundle)  &&  tsc -p tsconfig.build.json (declarations)
                                     angular:      ng-packagr (partial-Ivy, FESM2022) with package-local TypeScript 6
```

- **ESM-only, ES2022, `sideEffects: false`** (CSS excepted), dependencies external. Apps tree-shake per export.
- **TypeScript 7** (native compiler) for typecheck and declarations. ng-packagr needs the TS JS API, so `@nemotron/angular` pins TS 6 locally.
- **Source-first development**: `tsconfig.base.json` `paths` and `vitest.shared.ts` alias `@nemotron/*` to `src`. Typecheck, tests and the playground never need a prior build. Build configs reset `paths`, so published declarations import `@nemotron/core` normally.
- Turbo caches `build` (`dist/**`), `typecheck` and `test`. Set `TURBO_TOKEN`/`TURBO_TEAM` in CI for remote caching (self-hostable with `ducktors/turborepo-remote-cache`).

## Testing strategy

| Layer                         | Tool                             | What                                                                                                                                                                  | Where                              |
| ----------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Unit                          | Vitest                           | pure logic: formula engine, TSV/HTML parsing, sort/filter, slash ranking, keymap, URL policy, SSE parser, embed parsing, geometry                                     | `packages/*/test`                  |
| Integration (headless editor) | Vitest + jsdom                   | real Lexical editors: commands, blocks API, markdown round-trips, collaboration between two Y.Docs, comments/suggestions, AI apply and conflict safety, docx contents | `packages/*/test`                  |
| Security                      | Vitest                           | XSS corpus (scripts, handlers, obfuscated schemes, CSS, iframes, SVG), structural limits, hostile nesting                                                             | `core/test/security.test.ts`       |
| Bindings                      | Vitest + framework runtimes      | React (act), Vue (createApp), Svelte action. Angular is verified by AOT compilation                                                                                   | `packages/{react,vue,svelte}/test` |
| E2E                           | Playwright                       | typing, IME-safe slash flows, paste from Excel/Sheets fixtures, DnD upload, multi-tab collab                                                                          | `apps/playground/e2e`              |
| Accessibility                 | Playwright + axe-core            | zero serious/critical violations; keyboard-only scripts                                                                                                               | `apps/playground/e2e/a11y.spec.ts` |
| Performance                   | Playwright + PerformanceObserver | long tasks while typing in a 1M-char doc; command p95                                                                                                                 | `apps/playground/e2e/perf.spec.ts` |
| Fuzz (planned)                | fast-check                       | random op sequences: state validity, markdown idempotence, CRDT convergence                                                                                           |                                    |

Current suite: **149 unit and integration tests across 12 packages** (`pnpm test`) and **16 Playwright e2e, accessibility and performance tests** (`pnpm e2e`), all passing.

Rules: every bug fix lands with a regression test. Coverage is reported (`vitest --coverage`) but not gated. Behavior tests matter more than line counts.

## CI/CD pipeline

`.github/workflows/ci.yml` (every PR and push to `master`):

1. `pnpm install --frozen-lockfile` (pnpm store cached)
2. `pnpm lint` (Biome)
3. `pnpm turbo run build typecheck test` on a Node 20 / 22 matrix (Ubuntu), plus Windows and macOS smoke runs on Node 22
4. E2E + a11y: Playwright (Chromium, Firefox, WebKit) against `vite preview`
5. Bundle size budgets (`pnpm size`) and dependency license allowlist (`pnpm licenses`: MIT, ISC, BSD, Apache-2.0, MPL-2.0)

`.github/workflows/release.yml` (push to `master`): Changesets opens or updates a "Version packages" PR. Merging it publishes to npm with **provenance** (`--provenance`, OIDC) and creates GitHub releases.

Also wired up: CodeQL (security-extended queries) and Dependabot (weekly, grouped).

## Versioning & releases

- **Changesets, fixed mode**: all `@nemotron/*` packages share one version, so users never wonder about compatibility.
- Every user-facing PR includes a changeset (`pnpm changeset`).
- Pre-releases use `changeset pre enter next`.

### Release checklist

- [ ] CI green on all platforms; e2e + axe clean
- [ ] Manual screen-reader smoke test (NVDA/Firefox, VoiceOver/Safari)
- [ ] Document-schema change? A migration and a fixture test exist
- [ ] Changelog reviewed; migration notes for breaking changes
- [ ] Security-relevant changes reviewed by a security-team member
