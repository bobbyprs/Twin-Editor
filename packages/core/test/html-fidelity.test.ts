import { $getRoot, $getState, $isElementNode, type LexicalNode } from "lexical";
import { afterEach, describe, expect, it } from "vitest";
import { $isInlineImageNode, createEditor, type EditorInstance, layoutTableState } from "../src";
import { SIGNATURE_HTML } from "./fixtures/signature";

let editor: EditorInstance;
afterEach(() => editor?.destroy());

function $all(): LexicalNode[] {
  const out: LexicalNode[] = [];
  const walk = (n: LexicalNode) => {
    out.push(n);
    if ($isElementNode(n)) for (const c of n.getChildren()) walk(c);
  };
  walk($getRoot());
  return out;
}

describe("HTML fidelity (email signatures)", () => {
  it("keeps every image, including linked icons, with sizes", () => {
    editor = createEditor({ initialContent: SIGNATURE_HTML, initialFormat: "html" });
    const images = editor.lexical.read(() => $all().filter($isInlineImageNode));
    expect(images).toHaveLength(6);
    expect(editor.lexical.read(() => images.map((i) => i.getAlt()))).toEqual([
      "Facebook",
      "X",
      "YouTube",
      "LinkedIn",
      "Instagram",
      "Black Friday",
    ]);
    expect(editor.lexical.read(() => images[5]!.getSize())).toEqual({ width: "140", height: "210" });
    expect(editor.lexical.read(() => images[0]!.getParent()?.getType())).toBe("link");
  });

  it("keeps nested layout tables, marked as borderless", () => {
    editor = createEditor({ initialContent: SIGNATURE_HTML, initialFormat: "html" });
    const tables = editor.lexical.read(() => $all().filter((n) => n.getType() === "table"));
    expect(tables).toHaveLength(2);
    expect(editor.lexical.read(() => tables.every((t) => $getState(t, layoutTableState)))).toBe(true);
  });

  it("preserves presentational CSS and legacy attributes as styles", () => {
    editor = createEditor({ initialContent: SIGNATURE_HTML, initialFormat: "html" });
    const json = JSON.stringify(editor.getDocument());
    expect(json).toContain("padding: 0 12px 0 0"); // td style
    expect(json).toContain("vertical-align: top"); // valign
    expect(json).toContain("background-color: #1b0b0b"); // bgcolor
    expect(json).toContain("margin: 0"); // p style
    expect(json).toContain("color: #555555"); // <font color>
    expect(json).toContain("font-family: Arial"); // table font
  });

  it("renders styles and layout-table guides in the DOM", async () => {
    editor = createEditor({ initialContent: SIGNATURE_HTML, initialFormat: "html" });
    const root = document.createElement("div");
    document.body.append(root);
    editor.mount(root);
    await Promise.resolve();
    const table = root.querySelector("table")!;
    expect(table.classList.contains("ed-table--layout")).toBe(true);
    expect(table.style.fontFamily).toContain("Arial");
    const cell = root.querySelector("td")!;
    expect(cell.style.padding).toBe("0px 12px 0px 0px");
    expect(root.querySelectorAll(".ed-inline-image img")).toHaveLength(6);
    root.remove();
  });

  it("exports email-ready HTML: border=0, styles, images; no editing guides", () => {
    editor = createEditor({ initialContent: SIGNATURE_HTML, initialFormat: "html" });
    const html = editor.export("html");
    expect(html).toContain('border="0"');
    expect(html).not.toContain("ed-table--layout");
    expect((html.match(/<img /g) ?? []).length).toBe(6);
    expect(html).toContain("https://cdn.example.com/banner.gif");
    expect(html).toMatch(/<td[^>]*style="[^"]*padding: 0 12px 0 0/);
  });

  it("keeps the space next to legacy <font> (rewritten to <span>)", () => {
    editor = createEditor({ initialContent: SIGNATURE_HTML, initialFormat: "html" });
    expect(editor.export("text")).toContain("A: My Company");
  });

  it("still strips dangerous content from pasted signatures", () => {
    editor = createEditor({
      initialContent: `<table border="0"><tr><td style="background-image: url(https://evil/x); position: fixed; padding: 4px"><img src="javascript:alert(1)" onerror="alert(1)"><img src="https://ok/a.png"></td></tr></table>`,
      initialFormat: "html",
    });
    const html = editor.export("html");
    expect(html).not.toMatch(/javascript:|onerror|url\(|position/);
    expect(html).toContain("padding: 4px");
    expect((html.match(/<img /g) ?? []).length).toBe(1);
  });

  it("resizes an inline image, dropping pasted CSS sizes", () => {
    editor = createEditor({
      initialContent: `<p><img src="https://ok/a.png" style="width: 300px; border-radius: 4px" width="300"></p>`,
      initialFormat: "html",
    });
    editor.lexical.update(
      () => {
        const img = $all().find($isInlineImageNode)!;
        img.setSize(150, 75);
      },
      { discrete: true },
    );
    const html = editor.export("html");
    expect(html).toContain('width="150"');
    expect(html).toContain('height="75"');
    expect(html).toContain("border-radius: 4px");
    expect(html).not.toContain("width: 300px");
  });
});
