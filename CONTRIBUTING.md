# Contributing

Thanks for helping. This project is meant to be built by its community, and this file explains how.

## Ways to contribute

- **Report bugs.** Use the bug template and include a minimal reproduction. A failing test is ideal.
- **Fix issues.** Look for `good first issue` and `help wanted`. Comment before starting so work isn't duplicated.
- **Write plugins and blocks.** You don't need core changes for most features. See [docs/04-plugin-sdk.md](docs/04-plugin-sdk.md). Community plugins are listed in the docs once they meet the quality bar below.
- **Improve docs, translations and accessibility.** These are first-class contributions.
- **Propose bigger changes** with an RFC (see below).

## Development

```sh
pnpm install
pnpm playground          # live demo against sources
pnpm test                # all tests
pnpm --filter @nemotron/core test -- --watch
pnpm typecheck && pnpm lint
```

Requirements: Node ≥ 20, pnpm ≥ 10.

## Pull requests

1. Branch from `master`, using a name like `fix/table-paste-merged-cells`.
2. Keep each PR focused: one logical change.
3. **Add tests.** Bug fixes need a regression test. Features need behavior tests (see [testing strategy](docs/12-build-test-release.md#testing-strategy)).
4. Run `pnpm changeset` for any user-facing change.
5. `pnpm lint && pnpm typecheck && pnpm test` must pass.
6. Fill in the PR template. UI changes need before/after screenshots and keyboard and screen-reader notes.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(tables): …`, `fix(core): …`).

### Review

- One maintainer approval is enough for feature packages. Changes to `@nemotron/core` or public types need **two**, including one core maintainer.
- Security-sensitive code (`core/src/security`, `paste`, serializers, providers) also needs a security-team review.
- Reviews aim for a first response within 3 working days.

## Code standards

- TypeScript `strict`. No `any` in public APIs.
- Respect the [layering rules](docs/01-architecture.md#layering-rules-enforced-in-review): core never imports feature packages, and feature packages never import each other.
- Every `register*` and listener returns or records a `Dispose`. No module-level side effects.
- Never `innerHTML` untrusted data. Use `textContent`, DOM APIs or `escapeHtml`.
- Accessibility: every interaction needs a keyboard path, an accessible name and a visible focus style.
- Performance: no O(n) work per keystroke over the whole document unless it is gated on `dirtyElements`.

## RFCs

Open an RFC (a GitHub Discussion in the **RFC** category, using the template) for:

- new public APIs in `@nemotron/core`, or breaking changes anywhere;
- document-schema changes;
- new packages in the monorepo;
- changes to governance or licensing.

RFCs stay open for at least 7 days and are accepted by lazy consensus of the relevant maintainers, or by a TSC vote for core and governance.

## Developer Certificate of Origin

We use the [DCO](https://developercertificate.org/) instead of a CLA. Sign off each commit with `git commit -s`. Contributions are licensed under Apache-2.0, as stated in section 5 of the license.

## Code of Conduct

Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
