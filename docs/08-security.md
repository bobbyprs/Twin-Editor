# 08 · Security

## Threat model

| Source of untrusted input         | Risks                                       | Controls                                                                    |
| --------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------- |
| Paste (HTML, Lexical JSON, files) | XSS, CSS exfiltration, DoS by size or depth | Secure paste pipeline, sanitizer, structural validation, size gate          |
| Import (HTML, Markdown, JSON)     | same                                        | Sanitize-before-parse, `validateSerializedTree`, limits                     |
| Collaboration peers               | malicious ops, oversized docs               | Server-side auth (Hocuspocus hooks), node allowlist on load, limits         |
| Block data (plugins, imports)     | script URLs, HTML injection                 | `validate()` per block, URL policy, sanitized `toHTML`                      |
| AI output                         | prompt-injected HTML                        | Inserted as plain text only                                                 |
| Uploads                           | polyglots, disguised SVG/HTML               | Magic-byte sniffing, SVG never accepted, size caps, re-encoding strips EXIF |
| Embeds                            | arbitrary framing                           | Provider allowlist. iframe `src` constructed from extracted IDs, sandboxed  |

## Layers

1. **HTML sanitizer** (`sanitizeHtml`, `sanitizeHtmlWith(win, …)` for SSR):
   - a **dedicated DOMPurify instance per window**, so hooks never leak into the host app;
   - tag/attribute allowlists. `script style svg math form object embed base meta link` are forbidden;
   - **CSS property allowlist** (color, fonts, alignment, spacing…), rejecting `url()`, `expression()`, `@import`, `behavior`;
   - presentational CSS used by email HTML (margins, padding, borders, border-spacing, display…) and legacy attributes (`cellpadding`, `cellspacing`, `valign`, `bgcolor`, `<font>`) are allowed so signatures paste faithfully; `position`, `z-index`, `transform` and any `url()` stay blocked, so content can never overlay the editor UI;
   - `class` values restricted to the `ed-` prefix;
   - every `href/src/cite` goes through the URL policy; `rel="noopener noreferrer nofollow"` is forced on links;
   - iframes only from `security.allowedEmbedHosts`, https only, always sandboxed.
2. **URL policy** (`sanitizeUrl`): allows `http`, `https`, `mailto`, `tel`, relative and fragment URLs; raster `data:` images (PNG/JPEG/GIF/WebP/AVIF, never SVG) are allowed by default for TinyMCE parity (`security.allowDataImages: false` to disable); strips control, zero-width and BOM characters and U+FFFD _before_ checking the scheme (defeats `java\0script:` and similar tricks).
3. **Structural validation** (`validateSerializedTree`): node-type allowlist (only registered nodes), depth ≤ 64, nodes ≤ 500k, characters ≤ 5M, all configurable. Iterative, so hostile nesting cannot overflow the stack.
4. **Secure paste**: size gate → sanitize `text/html` → validate `application/x-lexical-editor` JSON (dropped if invalid) → Lexical's importer, which only creates registered nodes.
5. **Export is sanitized again.** Block serializer HTML goes through the sanitizer, so a buggy plugin cannot emit script.

## CSP compliance

The editor runs under:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self';
  img-src 'self' https: data:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com;
  connect-src 'self' <your collab/AI endpoints>
```

- No `eval` / `new Function`. The **formula engine is a hand-written parser and interpreter.**
- No injected `<style>` elements. Themes set CSS variables through the CSSOM (`style.setProperty`), which CSP permits. Styling ships as static `.css` files.
- Mermaid runs with `securityLevel: "strict"`.

> Vite's _dev server_ injects inline styles for HMR, so test your CSP against a production build.

## Responsible disclosure

See [SECURITY.md](../SECURITY.md).
