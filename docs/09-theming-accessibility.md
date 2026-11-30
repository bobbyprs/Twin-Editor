# 09 · Theming & accessibility

## Theme engine

- A theme is a flat token map: `{ name, colorScheme, extends?, tokens }`. Tokens become `--ed-<token>` custom properties on the editor shell.
- Built-in themes: **`light`**, **`dark`** (extends light), **`high-contrast`** (extends dark). `"auto"` follows `prefers-color-scheme` and `prefers-contrast: more`, live.
- Runtime switching: `editor.theme.set("dark")`. Custom themes: `registerTheme({ name: "brand", extends: "light", tokens: { accent: "#7c3aed" } })`.
- Stable class names (`ed-p`, `ed-h1`, `ed-callout--warning`, …) through the Lexical theme map, so you can restyle with plain CSS.
- **CSP-safe**: no style injection (see [security](08-security.md)).

| Token group    | Tokens                                                                        |
| -------------- | ----------------------------------------------------------------------------- |
| Surface & text | `bg fg fg-muted border surface surface-raised shadow`                         |
| Interaction    | `accent accent-fg selection focus-ring link`                                  |
| Semantic       | `info note tip success warning alert`                                         |
| Code           | `code-bg code-fg`                                                             |
| Type & shape   | `font-body font-mono font-size line-height radius motion-duration`            |
| Charts         | `chart-1…4 chart-grid` (CVD-validated separately for light and dark surfaces) |

## Accessibility (target: WCAG 2.2 AA)

| Requirement                   | Implementation                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name, role, value (4.1.2)     | Editable root: `role="textbox"`, `aria-multiline`, `aria-label`. Blocks: `role="group"` + `aria-roledescription`                                                                                                          |
| Keyboard (2.1.1)              | Every feature has a keyboard path: toolbar (roving tabindex, ←/→/Home/End), slash menu (↑/↓/Enter/Tab/Esc), block move (Alt+Shift+↑/↓), table resize (Mod+Alt+←/→), image resize (←/→ on the handle), Kanban move buttons |
| No keyboard trap (2.1.2)      | Inputs inside blocks stop propagation but never trap focus. Esc closes menus                                                                                                                                              |
| Focus visible (2.4.7, 2.4.11) | `:focus-visible` rings from the `focus-ring` token on every control                                                                                                                                                       |
| Status messages (4.1.3)       | Slash results, AI output and upload status use `aria-live="polite"`. Errors use `role="alert"`                                                                                                                            |
| Combobox pattern              | The editor root carries `aria-expanded`, `aria-controls` and `aria-activedescendant` for the slash listbox, so focus stays in the text                                                                                    |
| Contrast (1.4.3, 1.4.11)      | Light and dark tokens meet AA. `high-contrast` meets AAA for text. Chart colors are validated and backed by a legend, labels and a table view                                                                             |
| Reduced motion (2.3.3)        | `prefers-reduced-motion` disables transitions and animations                                                                                                                                                              |
| Forced colors                 | `forced-colors: active` maps pressed and selected states to system colors                                                                                                                                                 |
| Non-text content (1.1.1)      | Image blocks expose an alt-text field. Charts have `<title>` and a data table. Embeds have `title`                                                                                                                        |
| Reflow (1.4.10)               | Toolbars wrap, tables scroll inside their own container, layout works at 320px                                                                                                                                            |

**Testing.** Unit tests assert roles and attributes. The e2e suite (Playwright + axe-core, `apps/playground/e2e`) runs automated a11y scans and keyboard-only scenarios in CI. Releases also get a manual screen-reader pass (NVDA + Firefox, VoiceOver + Safari) per the [release checklist](12-build-test-release.md#release-checklist).

## Keyboard map

| Keys                                        | Action                                                                |
| ------------------------------------------- | --------------------------------------------------------------------- |
| Mod-B / I / U                               | bold / italic / underline                                             |
| Mod-Shift-X · Mod-E · Mod-. · Mod-, · Mod-\ | strike · inline code · superscript · subscript · clear formatting     |
| Mod-Alt-0…6                                 | paragraph · heading 1–6                                               |
| Mod-Shift-7 / 8 / 9                         | numbered / bulleted / check list                                      |
| Mod-Shift-B · Mod-Alt-C                     | quote · code block                                                    |
| Mod-Shift-L / E / R / J                     | align left / center / right / justify                                 |
| Tab / Shift-Tab                             | indent / outdent (lists, paragraphs); next/previous cell in tables    |
| Alt-Shift-↑ / ↓                             | move block                                                            |
| Mod-J                                       | AI prompt block                                                       |
| Mod-Alt-M                                   | comment on selection                                                  |
| Mod-Alt-Enter · Mod-Alt-← / →               | table: insert row · resize column                                     |
| `/`                                         | slash menu                                                            |
| Shift-F10 / Menu key                        | context menu at the caret (←/→ submenus, Esc closes)                  |
| Alt-F10                                     | focus the toolbar (←/→ move, ↓ opens a dropdown, Esc returns to text) |
| Ctrl-F9                                     | focus the floating context toolbar (e.g. table toolbar)               |
| Mod-K                                       | insert / edit link                                                    |
| ←/→ on an image handle                      | resize selected image (Shift: 50px, Home: natural size)               |
