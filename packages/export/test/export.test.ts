import { createEditor, type EditorInstance } from "@nemotron/core";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import { documentToDocx, exportPlugin, toHtmlDocument } from "../src";

let editor: EditorInstance;
afterEach(() => editor?.destroy());

const read = (bytes: Uint8Array) => {
  const files = unzipSync(bytes);
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
};

describe("docx", () => {
  it("produces a valid package with headings, runs, lists, links and tables", () => {
    editor = createEditor({
      initialContent: `<h1>Report</h1>
        <p><b>Bold</b> <i>italic</i> <u>under</u> <a href="https://example.com">link</a> &lt;&amp;&gt;</p>
        <ul><li>one</li><li>two<ul><li>nested</li></ul></li></ul>
        <ol><li>first</li></ol>
        <table><tr><th>A</th><th>B</th></tr><tr><td colspan="2">wide</td></tr></table>`,
      initialFormat: "html",
    });
    const files = read(documentToDocx(editor.getDocument(), { title: "Q3" }));
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        "[Content_Types].xml",
        "_rels/.rels",
        "word/document.xml",
        "word/styles.xml",
        "word/numbering.xml",
      ]),
    );
    const doc = files["word/document.xml"]!;
    expect(doc).toContain('<w:pStyle w:val="Heading1"/>');
    expect(doc).toMatch(/<w:b\/><\/w:rPr><w:t xml:space="preserve">Bold/);
    expect(doc).toContain("<w:i/>");
    expect(doc).toContain('<w:u w:val="single"/>');
    expect(doc).toContain("&lt;&amp;&gt;");
    expect(doc).toContain("<w:hyperlink");
    expect(files["word/_rels/document.xml.rels"]).toContain('Target="https://example.com"');
    expect(doc).toContain('<w:ilvl w:val="1"/>'); // nested list
    expect(doc).toContain('<w:numId w:val="2"/>'); // numbered list
    expect(doc).toContain('<w:gridSpan w:val="2"/>');
    expect(files["docProps/core.xml"]).toContain("<dc:title>Q3</dc:title>");
  });

  it("drops unsafe link targets", () => {
    editor = createEditor();
    const doc = {
      format: "editor-document" as const,
      schemaVersion: 1,
      content: {
        root: {
          type: "root",
          children: [
            {
              type: "paragraph",
              children: [{ type: "link", url: "javascript:alert(1)", children: [{ type: "text", text: "x", format: 0 }] }],
            },
          ],
        },
      } as never,
    };
    const files = read(documentToDocx(doc));
    expect(files["word/_rels/document.xml.rels"]).not.toContain("javascript");
    expect(files["word/document.xml"]).toContain(">x<");
  });
});

describe("html document", () => {
  it("wraps sanitized content with a restrictive CSP", () => {
    editor = createEditor({ plugins: [exportPlugin()], initialContent: "<p>Hi<script>x</script></p>", initialFormat: "html" });
    const html = toHtmlDocument(editor, { title: "T<i>" });
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("<title>T&lt;i&gt;</title>");
    expect(html).not.toContain("<script");
    expect(editor.export("html-document")).toContain("Hi");
  });
});
