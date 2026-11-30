import { $getRoot, $isParagraphNode } from "lexical";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, defineBlock, definePlugin, type EditorInstance, registerBlock } from "../src";

let editor: EditorInstance;
afterEach(() => editor?.destroy());

/** Put the caret at the end of the document. */
function selectEnd(e: EditorInstance) {
  e.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
}

const counter = defineBlock<{ count: number }>({
  name: "test/counter",
  title: "Counter",
  commands: ["/counter"],
  lazy: false,
  defaultData: () => ({ count: 0 }),
  validate: (d): d is { count: number } => typeof (d as { count?: unknown }).count === "number",
  render: ({ container, data }) => {
    container.textContent = `count=${data.count}`;
    return { update: (next) => (container.textContent = `count=${next.count}`) };
  },
  serializer: {
    toPlainText: (d) => `[counter ${d.count}]`,
    toHTML: (d) => `<span onclick="x()">${d.count}</span>`,
  },
});

describe("createEditor", () => {
  it("imports and exports plain text", () => {
    editor = createEditor({ initialContent: "line one\nline two", initialFormat: "text" });
    expect(editor.export("text")).toBe("line one\nline two");
    expect(editor.blocks.list()).toHaveLength(2);
  });

  it("round-trips HTML and sanitizes on import", () => {
    editor = createEditor({
      initialContent: `<h2>Title</h2><p>Hello <b>world</b><script>alert(1)</script></p>`,
      initialFormat: "html",
    });
    const html = editor.export("html");
    expect(html).toContain("<h2");
    expect(html).toContain("world");
    expect(html).not.toContain("script");
  });

  it("round-trips the JSON document envelope", () => {
    editor = createEditor({ initialContent: "a\nb", initialFormat: "text" });
    const doc = editor.getDocument();
    expect(doc.schemaVersion).toBe(1);
    const other = createEditor();
    other.setDocument(doc);
    expect(other.export("text")).toBe("a\nb");
    other.destroy();
  });

  it("rejects documents with unregistered node types", () => {
    editor = createEditor();
    expect(() =>
      editor.setDocument({
        format: "editor-document",
        schemaVersion: 1,
        content: { root: { type: "root", children: [{ type: "evil" }] } } as never,
      }),
    ).toThrow(/Unknown node type/);
  });

  it("gives a helpful error for missing format providers", () => {
    editor = createEditor();
    expect(() => editor.export("markdown")).toThrow(/@nemotron\/markdown/);
  });
});

describe("commands", () => {
  it("turns a paragraph into a heading and reports active state", () => {
    editor = createEditor({ initialContent: "Title", initialFormat: "text" });
    selectEnd(editor);
    expect(editor.exec("block.heading", 2)).toBe(true);
    expect(editor.export("html")).toMatch(/<h2[^>]*>.*Title/);
    expect(editor.isActive("block.heading", 2)).toBe(true);
    expect(editor.isActive("block.heading", 3)).toBe(false);
  });

  it("wraps blocks in a callout and unwraps on second toggle", () => {
    editor = createEditor({ initialContent: "Careful", initialFormat: "text" });
    selectEnd(editor);
    editor.exec("block.callout", "warning");
    expect(editor.blocks.list()[0]!.type).toBe("callout");
    expect(editor.export("html")).toContain('data-callout="warning"');
    selectEnd(editor);
    editor.exec("block.callout", "warning");
    expect(editor.blocks.list()[0]!.type).toBe("paragraph");
  });

  it("applies inline styles (font, color) through the style command", () => {
    editor = createEditor({ initialContent: "colour", initialFormat: "text" });
    editor.lexical.update(() => $getRoot().select(0, $getRoot().getChildrenSize()), { discrete: true });
    editor.exec("format.color", "#ff0000");
    expect(editor.export("html")).toMatch(/color: (#ff0000|rgb\(255, 0, 0\))/);
  });

  it("rejects unsafe link URLs", () => {
    editor = createEditor({ initialContent: "x", initialFormat: "text" });
    expect(editor.exec("link.toggle", "javascript:alert(1)")).toBe(false);
  });

  it("records command metrics and emits command events", () => {
    editor = createEditor();
    const seen: string[] = [];
    editor.on("command", (e) => seen.push(e.id));
    editor.exec("history.undo");
    expect(seen).toEqual(["history.undo"]);
    expect(editor.metrics().commands.samples).toBe(1);
  });

  it("reports unknown commands without throwing", () => {
    const onError = vi.fn();
    editor = createEditor({ onError });
    expect(editor.exec("nope")).toBe(false);
    expect(onError).toHaveBeenCalled();
  });
});

describe("blocks SDK", () => {
  it("registers a block with its slash command", () => {
    editor = createEditor();
    registerBlock(editor, counter);
    expect(editor.registry.blocks().map((b) => b.name)).toContain("test/counter");
    expect(editor.registry.slashCommands().some((s) => s.triggers.includes("counter"))).toBe(true);
  });

  it("inserts, updates, duplicates, moves and removes blocks by stable id", () => {
    editor = createEditor({ initialContent: "first", initialFormat: "text" });
    registerBlock(editor, counter);
    const id = editor.blocks.insert("test/counter", { count: 1 });
    expect(editor.blocks.getData(id)).toEqual({ count: 1 });
    expect(editor.export("text")).toContain("[counter 1]");

    expect(editor.blocks.setData(id, { count: 5 })).toBe(true);
    expect(editor.blocks.setData(id, { count: "bad" } as never)).toBe(false);
    expect(editor.blocks.getData(id)).toEqual({ count: 5 });

    const copy = editor.blocks.duplicate(id);
    expect(copy).toBeTruthy();
    expect(copy).not.toBe(id);
    expect(editor.blocks.list().filter((b) => b.blockType === "test/counter")).toHaveLength(2);

    expect(editor.blocks.move(id, 0)).toBe(true);
    expect(editor.blocks.list()[0]!.id).toBe(id);

    expect(editor.blocks.remove(id)).toBe(true);
    expect(editor.blocks.getData(id)).toBeNull();
  });

  it("sanitizes block serializer HTML on export", () => {
    editor = createEditor();
    registerBlock(editor, counter);
    editor.blocks.insert("test/counter", { count: 3 });
    const html = editor.export("html");
    expect(html).toContain("data-ed-block");
    expect(html).not.toContain("onclick");
  });

  it("preserves data of unknown blocks across a round-trip", () => {
    editor = createEditor();
    registerBlock(editor, counter);
    editor.blocks.insert("test/counter", { count: 9 });
    const doc = editor.getDocument();
    const other = createEditor(); // no counter block registered
    other.setDocument(doc);
    expect(JSON.stringify(other.getDocument())).toContain('"count":9');
    other.destroy();
  });

  it("mounts block renderers into the DOM and pushes incremental updates", async () => {
    editor = createEditor();
    registerBlock(editor, counter);
    const root = document.createElement("div");
    document.body.append(root);
    editor.mount(root);
    const id = editor.blocks.insert("test/counter", { count: 1 });
    await Promise.resolve();
    expect(root.querySelector(".ed-block__body")?.textContent).toBe("count=1");
    editor.blocks.setData(id, { count: 2 });
    await Promise.resolve();
    expect(root.querySelector(".ed-block__body")?.textContent).toBe("count=2");
    root.remove();
  });
});

describe("plugins", () => {
  it("runs setup in dependency order and disposes everything", () => {
    const order: string[] = [];
    const a = definePlugin({ name: "@t/a", setup: () => void order.push("a") });
    const b = definePlugin({
      name: "@t/b",
      dependencies: ["@t/a"],
      setup(ctx) {
        order.push("b");
        ctx.registerCommand({ id: "b.hello", run: () => true });
        ctx.registerToolbarItem({ id: "b.btn", label: "Hello", command: "b.hello" });
      },
    });
    editor = createEditor({ plugins: [b, a] });
    expect(order).toEqual(["a", "b"]);
    expect(editor.exec("b.hello")).toBe(true);

    const dispose = editor.use(
      definePlugin({ name: "@t/c", setup: (ctx) => void ctx.registerCommand({ id: "c.cmd", run: () => true }) }),
    );
    expect(editor.registry.commands().some((c) => c.id === "c.cmd")).toBe(true);
    dispose();
    expect(editor.registry.commands().some((c) => c.id === "c.cmd")).toBe(false);
  });

  it("refuses runtime plugins that need new nodes", () => {
    editor = createEditor();
    class Fake {}
    expect(() => editor.use({ name: "@t/nodes", nodes: [Fake as never] })).toThrow(/up front/);
  });
});

describe("mounting & accessibility", () => {
  it("sets textbox semantics and placeholder state", async () => {
    editor = createEditor({ ariaLabel: "Document body", placeholder: "Type / for commands" });
    const root = document.createElement("div");
    document.body.append(root);
    editor.mount(root);
    expect(root.getAttribute("role")).toBe("textbox");
    expect(root.getAttribute("contenteditable")).toBe("true");
    editor.setEditable(false);
    expect(root.getAttribute("contenteditable")).toBe("false");
    expect(root.getAttribute("aria-readonly")).toBe("true");
    editor.setEditable(true);
    expect(root.getAttribute("aria-multiline")).toBe("true");
    expect(root.getAttribute("aria-label")).toBe("Document body");
    expect(root.hasAttribute("data-empty")).toBe(true);
    editor.import("not empty", "text");
    await Promise.resolve();
    expect(root.hasAttribute("data-empty")).toBe(false);
    root.remove();
  });
});

describe("scale", () => {
  it("handles a 1,000,000+ character document (model level)", () => {
    const line = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.";
    const text = Array.from({ length: 10_000 }, () => line).join("\n");
    expect(text.length).toBeGreaterThan(1_000_000);
    const t0 = performance.now();
    editor = createEditor({ initialContent: text, initialFormat: "text" });
    const importMs = performance.now() - t0;
    expect(editor.blocks.list()).toHaveLength(10_000);
    selectEnd(editor);
    const t1 = performance.now();
    editor.exec("format.bold");
    const cmdMs = performance.now() - t1;
    // Loose bounds: jsdom under parallel CI load. Real frame budgets are enforced
    // in a real browser by apps/playground/e2e/perf.spec.ts.
    expect(importMs).toBeLessThan(60_000); // ~0.4s in Chromium; catches O(n²) regressions, not frame budgets
    expect(cmdMs).toBeLessThan(2_000);
    editor.lexical.read(() => expect($isParagraphNode($getRoot().getFirstChild())).toBe(true));
  }, 60_000);
});
