import { describe, expect, it } from "vitest";
import { filterStyle, sanitizeHtml, sanitizeUrl, validateSerializedTree } from "../src";

describe("sanitizeHtml", () => {
  it("removes scripts, event handlers and javascript: URLs", () => {
    const out = sanitizeHtml(
      `<p onclick="alert(1)">hi<script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">x</a></p>`,
    );
    expect(out).not.toMatch(/script|onclick|onerror|javascript:/i);
    expect(out).toContain("<p>hi");
  });

  it("neutralises obfuscated javascript: URLs", () => {
    for (const href of ["jav\tascript:alert(1)", " JAVASCRIPT:alert(1)", "java\u0000script:alert(1)", "vbscript:x"]) {
      expect(sanitizeHtml(`<a href="${href}">x</a>`)).not.toMatch(/href/);
    }
  });

  it("keeps safe links and forces rel=noopener", () => {
    const out = sanitizeHtml(`<a href="https://example.com">x</a>`);
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
  });

  it("filters CSS to an allowlist and drops url()/expression()", () => {
    const out = sanitizeHtml(
      `<span style="color: red; position: fixed; background-image: url(evil); font-weight: bold">x</span>`,
    );
    expect(out).toContain("color: red");
    expect(out).toContain("font-weight: bold");
    expect(out).not.toMatch(/position|url\(/);
    expect(filterStyle("color: expression(alert(1))")).toBe("");
  });

  it("drops style, svg, form, iframe by default", () => {
    const out = sanitizeHtml(
      `<style>*{}</style><svg onload=alert(1)></svg><form></form><iframe src="https://evil.com"></iframe>ok`,
    );
    expect(out).toBe("ok");
  });

  it("allows iframes only from allowlisted https hosts, sandboxed", () => {
    const opts = { allowedEmbedHosts: ["youtube-nocookie.com"] };
    const ok = sanitizeHtml(`<iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe>`, opts);
    expect(ok).toContain("<iframe");
    expect(ok).toContain("sandbox=");
    expect(sanitizeHtml(`<iframe src="https://evil.com/embed"></iframe>`, opts)).not.toContain("iframe");
    expect(sanitizeHtml(`<iframe src="http://youtube-nocookie.com/embed"></iframe>`, opts)).not.toContain("iframe");
  });

  it("strips non-prefixed classes", () => {
    expect(sanitizeHtml(`<p class="ed-p evil">x</p>`)).toBe(`<p class="ed-p">x</p>`);
  });

  it("does not pollute the global DOMPurify hooks between calls", () => {
    sanitizeHtml(`<a href="https://a.com">x</a>`);
    expect(sanitizeHtml(`<b>ok</b>`)).toBe("<b>ok</b>");
  });
});

describe("sanitizeUrl", () => {
  it.each([
    ["https://a.com", "https://a.com"],
    ["mailto:a@b.c", "mailto:a@b.c"],
    ["/path", "/path"],
    ["#frag", "#frag"],
    ["//cdn.com/x", "https://cdn.com/x"],
    ["javascript:alert(1)", null],
    ["data:text/html,<script>", null],
    ["data:image/svg+xml;base64,AAAA", null],
    ["", null],
  ])("%s → %s", (input, expected) => {
    expect(sanitizeUrl(input)).toBe(expected);
  });

  it("allows raster data images only when enabled", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(sanitizeUrl(png)).toBeNull();
    expect(sanitizeUrl(png, { allowDataImages: true })).toBe(png);
  });
});

describe("validateSerializedTree", () => {
  const types = new Set(["root", "paragraph", "text"]);

  it("accepts valid trees", () => {
    const tree = { type: "root", children: [{ type: "paragraph", children: [{ type: "text", text: "hi" }] }] };
    const r = validateSerializedTree(tree, types);
    expect(r.ok).toBe(true);
    expect(r.stats).toEqual({ nodes: 3, characters: 2, depth: 2 });
  });

  it("rejects unknown node types", () => {
    const r = validateSerializedTree({ type: "root", children: [{ type: "evil" }] }, types);
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/Unknown node type "evil"/);
  });

  it("rejects hostile nesting without overflowing the stack", () => {
    let node: Record<string, unknown> = { type: "paragraph" };
    for (let i = 0; i < 100_000; i++) node = { type: "paragraph", children: [node] };
    const r = validateSerializedTree({ type: "root", children: [node] }, types);
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/Nesting too deep/);
  });

  it("enforces character limits", () => {
    const tree = { type: "root", children: [{ type: "text", text: "x".repeat(101) }] };
    const r = validateSerializedTree(tree, types, { maxCharacters: 100, maxDepth: 10, maxNodes: 10 });
    expect(r.ok).toBe(false);
  });
});
