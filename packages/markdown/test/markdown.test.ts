import { createEditor, defineBlock, type EditorInstance, registerBlock } from "@nemotron/core";
import { afterEach, describe, expect, it } from "vitest";
import { htmlToMarkdown, markdownPlugin, markdownToHtml } from "../src";

let editor: EditorInstance;
afterEach(() => editor?.destroy());

const make = () => createEditor({ plugins: [markdownPlugin()] });

const roundTrip = (md: string) => {
  editor = make();
  editor.import(md, "markdown");
  return editor.export("markdown");
};

describe("markdown", () => {
  it("round-trips headings, emphasis, lists, quotes and code", () => {
    const md = [
      "# Title",
      "",
      "Some **bold**, *italic*, ~~strike~~ and `code`.",
      "",
      "- one",
      "- two",
      "",
      "1. first",
      "2. second",
      "",
      "> quoted",
      "",
      "```ts",
      "const x = 1;",
      "```",
    ].join("\n");
    const out = roundTrip(md);
    for (const fragment of [
      "# Title",
      "**bold**",
      "*italic*",
      "~~strike~~",
      "`code`",
      "- one",
      "1. first",
      "> quoted",
      "```ts",
      "const x = 1;",
    ]) {
      expect(out).toContain(fragment);
    }
  });

  it("round-trips task lists and horizontal rules", () => {
    const out = roundTrip("- [ ] todo\n- [x] done\n\n---\n\nafter");
    expect(out).toContain("- [ ] todo");
    expect(out).toContain("- [x] done");
    expect(out).toContain("---");
  });

  it("maps GitHub alerts to callouts and back", () => {
    editor = make();
    editor.import("> [!WARNING]\n> Be careful\n\nafter", "markdown");
    expect(editor.blocks.list()[0]!.type).toBe("callout");
    expect(editor.export("html")).toContain('data-callout="warning"');
    const out = editor.export("markdown");
    expect(out).toContain("> [!WARNING]");
    expect(out).toContain("> Be careful");
  });

  it("round-trips GFM tables", () => {
    const out = roundTrip("| Name | Qty |\n| --- | --- |\n| Apple | 3 |\n| Pear | 5 |");
    expect(out).toContain("| Name | Qty |");
    expect(out).toContain("| --- | --- |");
    expect(out).toContain("| Pear | 5 |");
  });

  it("serializes SDK blocks as fenced blocks and restores their data", () => {
    editor = make();
    registerBlock(
      editor,
      defineBlock<{ count: number }>({
        name: "test/counter",
        defaultData: () => ({ count: 0 }),
        render: () => {},
      }),
    );
    editor.blocks.insert("test/counter", { count: 7 });
    const md = editor.export("markdown");
    expect(md).toContain("```block:test/counter");

    editor.import(md, "markdown");
    const block = editor.blocks.list().find((b) => b.blockType === "test/counter");
    expect(block).toBeTruthy();
    expect(editor.blocks.getData(block!.id)).toEqual({ count: 7 });
  });

  it("supports custom fences (```mermaid)", () => {
    editor = make();
    registerBlock(
      editor,
      defineBlock<{ source: string }>({
        name: "mermaid",
        defaultData: () => ({ source: "" }),
        render: () => {},
        serializer: {
          fence: "mermaid",
          fromMarkdown: (body) => ({ source: body }),
          toMarkdown: (d) => `\`\`\`mermaid\n${d.source}\n\`\`\``,
        },
      }),
    );
    editor.import("```mermaid\ngraph TD; A-->B\n```", "markdown");
    const block = editor.blocks.list().find((b) => b.blockType === "mermaid");
    expect(editor.blocks.getData(block!.id)).toEqual({ source: "graph TD; A-->B" });
    expect(editor.export("markdown")).toContain("```mermaid\ngraph TD; A-->B\n```");
  });

  it("maps ![alt](src) to the image block when registered", () => {
    editor = make();
    registerBlock(
      editor,
      defineBlock<{ src: string; alt: string; caption: string }>({
        name: "image",
        defaultData: () => ({ src: "", alt: "", caption: "" }),
        render: () => {},
        serializer: { toMarkdown: (d) => `![${d.alt}](${d.src})` },
      }),
    );
    editor.import('![A cat](https://ex.com/cat.png "Caption")', "markdown");
    const block = editor.blocks.list().find((b) => b.blockType === "image")!;
    expect(editor.blocks.getData(block.id)).toEqual({ src: "https://ex.com/cat.png", alt: "A cat", caption: "Caption" });
    expect(editor.export("markdown")).toContain("![A cat](https://ex.com/cat.png)");
  });

  it("converts between markdown and HTML headlessly, sanitizing", () => {
    expect(markdownToHtml("## Hi **there**")).toMatch(/<h2[^>]*>.*Hi.*there/s);
    expect(htmlToMarkdown('<h3>Sub</h3><p><a href="javascript:x">bad</a> <a href="https://ok.com">ok</a></p>')).toMatch(
      /### Sub[\s\S]*\[ok\]\(https:\/\/ok\.com\)/,
    );
  });
});
