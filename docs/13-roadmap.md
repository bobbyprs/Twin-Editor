# 13 · Roadmap & production implementation plan

## Feature matrix (current state, honest)

✅ implemented and tested · 🟡 partial · 🔜 planned

### Editing

| Feature                                                                  | State | Notes                                                                 |
| ------------------------------------------------------------------------ | ----- | --------------------------------------------------------------------- |
| Bold, italic, underline, strike, inline code, super/subscript, highlight | ✅    |                                                                       |
| Font family/size, text & background color                                | ✅    | `format.*` style commands. A picker UI is left to the host (headless) |
| Alignment, indentation, line height, LTR/RTL                             | ✅    |                                                                       |
| Bullet / numbered / check lists, nesting, multi-level numbering          | ✅    | decimal → alpha → roman by depth                                      |
| Headings H1–H6, quote, code block                                        | ✅    | Syntax highlighting: 🔜 Prism/Shiki extension (lazy)                  |
| Callout, alert, note, warning, info, tip, success                        | ✅    | `CalloutNode` + GitHub-alert markdown                                 |
| Slash commands (all listed in the brief) + plugin commands               | ✅    | `/faq` → FAQ block                                                    |
| Block move (keyboard), insert, remove, duplicate                         | ✅    | Drag handle with pointer DnD between top-level blocks: 🔜             |

### HTML fidelity (TinyMCE parity)

| Feature                                                                                                        | State | Notes                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Paste email signatures / Outlook / Gmail / Word HTML with layout intact                                        | ✅    | Inline images, nested layout tables, `cellpadding`/`cellspacing`/`valign`/`bgcolor`, `<font>`, inline CSS; dashed editing guides not exported |
| Inline image resize (handles + keyboard), image properties dialog                                              | ✅    |                                                                                                                                               |
| Right-click context menu (Link, Image, Cell/Row/Column, Table properties)                                      | ✅    | Extensible via `registerMenu({ location: "context" })`                                                                                        |
| TinyMCE-style toolbar: block/font/size dropdowns, color palettes, list-style split buttons, "…" overflow, help | ✅    | Same renderer in vanilla and React                                                                                                            |
| Floating table toolbar                                                                                         | ✅    | Extensible via `registerContextToolbar()`                                                                                                     |

### Tables

| Feature                                         | State | Notes                                                                                   |
| ----------------------------------------------- | ----- | --------------------------------------------------------------------------------------- |
| Insert, rows/cols, delete, header row, striping | ✅    |                                                                                         |
| Merge / split cells                             | ✅    | Lexical `$mergeCells` / `$unmergeCell`                                                  |
| Resize columns & rows                           | ✅    | pointer + keyboard                                                                      |
| Freeze columns (N) & header row                 | ✅    |                                                                                         |
| Keyboard navigation                             | ✅    | Tab/Shift-Tab, arrows, cell selection                                                   |
| Formulas                                        | ✅    | 20 functions, refs, ranges, cycle detection. Results shown as a non-destructive overlay |
| Paste from Excel / Google Sheets                | ✅    | TSV with quoting, HTML tables with spans                                                |
| Sort                                            | ✅    | stable, numeric-aware, header-aware                                                     |
| Filter                                          | ✅    | view-only, never changes the document. UI is headless                                   |
| Database-like tables (typed columns, views)     | 🔜    | phase 4                                                                                 |

### Media

| Feature                                                                  | State |
| ------------------------------------------------------------------------ | ----- |
| Drag & drop / clipboard upload, upload adapters (data URL, HTTP)         | ✅    |
| Resize, rotate, crop (non-destructive), captions, alt text, lazy loading | ✅    |
| Compression + EXIF stripping (canvas re-encode)                          | ✅    |
| YouTube, Vimeo, Loom, CodePen, Figma embeds; video & audio files         | ✅    |
| Free-form crop UI (drag handles)                                         | 🔜    |

### Blocks

| Block                                                                      | State                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------- |
| Text, heading, image, video, audio, table, code, callout, divider          | ✅                                                      |
| Mermaid (diagrams and flowcharts), Kanban, Timeline, Chart, FAQ, AI prompt | ✅                                                      |
| Form block                                                                 | 🔜 phase 4                                              |
| Whiteboard / drawing canvas, mind map                                      | 🔜 phase 4 (tldraw/Excalidraw-style blocks via the SDK) |

### Platform

| Feature                                                               | State | Notes                                                                                                |
| --------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------- |
| Plugin SDK (all `register*` APIs)                                     | ✅    |                                                                                                      |
| Custom Block SDK + React/Vue/Svelte/Angular component blocks          | ✅    | Angular verified by AOT build. Runtime tests 🔜                                                      |
| Markdown import/export/shortcuts, GFM                                 | ✅    |                                                                                                      |
| HTML / JSON / text / DOCX / PDF / standalone HTML                     | ✅    | DOCX import: 🔜 (mammoth-style converter)                                                            |
| AI: 8 providers, 8 actions, prompt block, redaction, cancel           | ✅    | Inline diff preview before accepting: 🔜                                                             |
| Collaboration: CRDT, presence, cursors, offline, multi-tab, versions  | ✅    |                                                                                                      |
| Comments, suggestions                                                 | ✅    | Comment UI components per framework: 🔜 (playground has a reference sidebar)                         |
| **Track changes** (insertions/deletions recorded inline while typing) | 🔜    | phase 3. Design: a `SuggestionMode` that wraps edits in insert/delete marks attributed to the author |
| Version diff view                                                     | 🔜    | phase 3                                                                                              |
| Themes: light, dark, high-contrast, custom, runtime switch            | ✅    |                                                                                                      |
| Accessibility features                                                | ✅    | Formal WCAG 2.2 AA audit by an external party: 🔜 before 1.0                                         |
| Security: sanitize, URL/CSS policy, CSP, validation, secure paste     | ✅    | External pentest: 🔜 before 1.0                                                                      |

## Phased plan to 1.0

| Phase                                | Scope                                                                                                                                                                              | Exit criteria                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **0 · Foundation** _(done)_          | Monorepo, core, SDK, security, 12 packages, playground, docs                                                                                                                       | 149 unit + 16 e2e tests green; all build                                                     |
| **1 · Hardening** (≈ 6 weeks)        | Playwright e2e + axe in CI on 3 browsers; perf suite with budgets; fuzzing (fast-check) for markdown idempotence and CRDT convergence; IME and Android testing; size-limit budgets | Zero serious axe violations; p95 budgets met on mid-range hardware; fuzzers run 1M ops clean |
| **2 · UX completeness** (≈ 8 weeks)  | Block drag handles + block menu, floating selection toolbar, link popover, color/font pickers, table toolbar, comment UI kits per framework, code highlighting                     | Usability testing with 10 users per persona (writer, engineer, PM)                           |
| **3 · Collaboration+** (≈ 8 weeks)   | Track changes, version diff, Hocuspocus reference server (Docker), auth recipes, comment notifications                                                                             | Two-week internal dogfood with 20 concurrent editors                                         |
| **4 · Advanced blocks** (≈ 10 weeks) | Database tables, forms, whiteboard, mind map, DOCX import                                                                                                                          | Each block ships its SDK example and docs                                                    |
| **5 · 1.0**                          | API freeze, external a11y audit and pentest, migration guide from TinyMCE/CKEditor/Quill/Tiptap, LTS policy                                                                        | RFC sign-off from the TSC; documented LTS (18 months)                                        |

## Risks

| Risk                          | Mitigation                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Lexical API churn (still 0.x) | Single integration layer in core; versioned document envelope; pinned engine range; upstream contributions |
| Scope creep vs. quality       | Feature packages are independent; core stays small; RFC process for core changes                           |
| Maintainer burnout            | Governance with multiple maintainers per area, Open Collective funding, triage rotation                    |
