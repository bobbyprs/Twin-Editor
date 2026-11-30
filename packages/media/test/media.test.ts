import { createEditor, type EditorInstance } from "@nemotron/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  embedHosts,
  fitWithin,
  httpUploadAdapter,
  mediaPlugin,
  normalizeCrop,
  parseEmbed,
  rotatedSize,
  sniffMedia,
  validateFile,
} from "../src";

const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(16).fill(0)]);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

describe("embeds", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90"],
    ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/abcDEF12345", "https://www.youtube-nocookie.com/embed/abcDEF12345"],
    ["https://vimeo.com/123456789", "https://player.vimeo.com/video/123456789"],
    ["https://vimeo.com/123456789/abcdef1234", "https://player.vimeo.com/video/123456789?h=abcdef1234"],
    [
      "https://www.loom.com/share/0123456789abcdef0123456789abcdef",
      "https://www.loom.com/embed/0123456789abcdef0123456789abcdef",
    ],
  ])("%s", (input, expected) => {
    expect(parseEmbed(input)?.embedUrl).toBe(expected);
  });

  it("rejects look-alike hosts and injection attempts", () => {
    expect(parseEmbed("https://youtube.com.evil.com/watch?v=abc")).toBeNull();
    expect(parseEmbed("javascript:alert(1)")).toBeNull();
    expect(parseEmbed('https://youtube.com/watch?v="><script>')).toBeNull();
  });

  it("lists hosts for the sanitizer allowlist", () => {
    expect(embedHosts()).toContain("youtube-nocookie.com");
  });
});

describe("file validation", () => {
  it("sniffs magic bytes and ignores declared types", async () => {
    expect(sniffMedia(PNG)?.mime).toBe("image/png");
    const svg = new Blob(['<svg onload="alert(1)">'], { type: "image/png" });
    const r = await validateFile(svg);
    expect(r.ok).toBe(false);
  });

  it("enforces size and kind policies", async () => {
    const png = new Blob([PNG], { type: "image/png" });
    expect((await validateFile(png, { maxSize: 4 })).ok).toBe(false);
    expect((await validateFile(png, { kinds: ["video"] })).ok).toBe(false);
    expect(await validateFile(png)).toEqual({ ok: true, mime: "image/png", kind: "image" });
  });
});

describe("geometry", () => {
  it("fits without upscaling", () => {
    expect(fitWithin({ width: 4000, height: 2000 }, { width: 1000 })).toEqual({ width: 1000, height: 500 });
    expect(fitWithin({ width: 100, height: 50 }, { width: 1000 })).toEqual({ width: 100, height: 50 });
  });
  it("swaps dimensions for quarter turns", () => {
    expect(rotatedSize({ width: 4, height: 3 }, 90)).toEqual({ width: 3, height: 4 });
    expect(rotatedSize({ width: 4, height: 3 }, -180)).toEqual({ width: 4, height: 3 });
  });
  it("normalizes crop rectangles", () => {
    expect(normalizeCrop({ x: 0.5, y: 0, width: 0.9, height: 2 })).toEqual({ x: 0.5, y: 0, width: 0.5, height: 1 });
    expect(normalizeCrop({ x: 0, y: 0, width: 1, height: 1 })).toBeNull();
  });
});

describe("upload adapters", () => {
  it("posts multipart and parses the URL", async () => {
    const fetch = vi.fn(async () => Response.json({ url: "https://cdn.example.com/a.png" }));
    const adapter = httpUploadAdapter({ url: "/upload", fetch: fetch as unknown as typeof globalThis.fetch });
    const result = await adapter.upload(new Blob([PNG]), {});
    expect(result.url).toBe("https://cdn.example.com/a.png");
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.body).toBeInstanceOf(FormData);
  });
});

describe("media plugin", () => {
  let editor: EditorInstance;
  afterEach(() => editor?.destroy());

  it("registers image/video/audio blocks with slash commands", () => {
    editor = createEditor({ plugins: [mediaPlugin()] });
    const names = editor.registry.blocks().map((b) => b.name);
    expect(names).toEqual(expect.arrayContaining(["image", "video", "audio"]));
    const triggers = editor.registry.slashCommands().flatMap((s) => s.triggers);
    expect(triggers).toEqual(expect.arrayContaining(["image", "video", "audio"]));
  });

  it("renders images lazily with alt text and rejects javascript: sources", async () => {
    editor = createEditor({ plugins: [mediaPlugin()], features: { lazyRendering: false } });
    const root = document.createElement("div");
    document.body.append(root);
    editor.mount(root);
    editor.exec("media.insertImage", { src: "https://example.com/cat.png", alt: "A cat" });
    await Promise.resolve();
    const img = root.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("A cat");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(() => editor.blocks.insert("image", { src: "javascript:alert(1)" })).toThrow(/Invalid data/);
    root.remove();
  });

  it("builds video embeds from provider ids only", async () => {
    editor = createEditor({ plugins: [mediaPlugin()], features: { lazyRendering: false } });
    const root = document.createElement("div");
    document.body.append(root);
    editor.mount(root);
    editor.exec("media.insertVideo", "https://youtu.be/dQw4w9WgXcQ");
    await Promise.resolve();
    const iframe = root.querySelector("iframe")!;
    expect(iframe.src).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(iframe.getAttribute("sandbox")).toContain("allow-scripts");
    expect(iframe.title).toBeTruthy();
    root.remove();
  });

  it("exports figure/img HTML and markdown", () => {
    editor = createEditor({ plugins: [mediaPlugin()] });
    editor.blocks.insert("image", { src: "https://example.com/a.png", alt: "Alt", caption: "Cap" });
    const html = editor.export("html");
    expect(html).toContain('<img src="https://example.com/a.png" alt="Alt"');
    expect(html).toContain("<figcaption>Cap</figcaption>");
  });
});
