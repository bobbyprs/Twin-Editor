import { $getRoot } from "lexical";
import { afterEach, describe, expect, it } from "vitest";
import { createEditor, createEditorUI, type EditorInstance, registerContextToolbar } from "../src";

let editor: EditorInstance;
let host: HTMLElement;
afterEach(() => {
  editor?.destroy();
  host?.remove();
});

function mountUI(text = "Hello world") {
  host = document.createElement("div");
  document.body.append(host);
  editor = createEditor({ initialContent: text, initialFormat: "text" });
  createEditorUI(editor, host);
  editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
  return host;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("list styles", () => {
  it("creates a numbered list with lower-alpha style, persisted and exported", async () => {
    editor = createEditor({ initialContent: "item", initialFormat: "text" });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    editor.exec("list.style", { listType: "number", style: "lower-alpha" });
    await tick();
    expect(editor.isActive("list.style", { listType: "number", style: "lower-alpha" })).toBe(true);
    expect(editor.isActive("list.number")).toBe(true);
    expect(JSON.stringify(editor.getDocument())).toContain("list-style-type: lower-alpha");
    expect(editor.export("html")).toMatch(/<ol[^>]*style="[^"]*list-style-type: lower-alpha/);
  });

  it("switches style on an existing bullet list", () => {
    editor = createEditor({ initialContent: "<ul><li>a</li></ul>", initialFormat: "html" });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    editor.exec("list.style", { listType: "bullet", style: "square" });
    expect(editor.export("html")).toMatch(/<ul[^>]*list-style-type: square/);
  });

  it("imports <ol type> from pasted HTML", () => {
    editor = createEditor({ initialContent: `<ol type="I"><li>x</li></ol>`, initialFormat: "html" });
    expect(editor.export("html")).toContain("list-style-type: upper-roman");
  });
});

describe("toolbar UI", () => {
  it("renders TinyMCE-style controls: block select, split list buttons, color pickers, help", () => {
    const root = mountUI();
    const bar = root.querySelector('[role="toolbar"][aria-label="Formatting"]')!;
    expect(bar.querySelector('.ed-tb-select[aria-label^="Blocks: Paragraph"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Numbered list styles"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Bullet list styles"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Background color options"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Clear formatting"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Help"]')).not.toBeNull();
    expect(bar.querySelectorAll('[tabindex="0"]')).toHaveLength(1); // roving tabindex
  });

  it("list style picker applies a style and keeps the selection", async () => {
    const root = mountUI("item");
    (root.querySelector('[aria-label="Numbered list styles"]') as HTMLButtonElement).click();
    const menu = root.querySelector('[role="menu"][aria-label="Numbered list styles"]')!;
    const tiles = Array.from(menu.querySelectorAll('[role="menuitemradio"]')).map((t) => t.getAttribute("aria-label"));
    expect(tiles).toEqual(["Default (1. 2. 3.)", "Lower alpha", "Lower greek", "Lower roman", "Upper alpha", "Upper roman"]);
    (menu.querySelector('[aria-label="Upper roman"]') as HTMLButtonElement).click();
    await tick();
    expect(editor.export("html")).toMatch(/<ol[^>]*list-style-type: upper-roman/);
  });

  it("block select reflects and changes the current block", async () => {
    const root = mountUI("Title");
    const select = () => root.querySelector(".ed-tb-select") as HTMLButtonElement;
    select().click();
    (root.querySelector('[role="menuitemradio"][aria-label="Heading 2"]') as HTMLButtonElement).click();
    await tick();
    expect(editor.export("html")).toMatch(/<h2/);
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    await tick();
    expect(select().getAttribute("aria-label")).toBe("Blocks: Heading 2");
  });

  it("color palette applies a background color", async () => {
    const root = mountUI("paint");
    editor.lexical.update(() => $getRoot().select(0, $getRoot().getChildrenSize()), { discrete: true });
    (root.querySelector('[aria-label="Background color options"]') as HTMLButtonElement).click();
    (root.querySelector('.ed-swatch[aria-label="#bfedd2"]') as HTMLButtonElement).click();
    await tick();
    expect(editor.export("html")).toMatch(/background-color: (#bfedd2|rgb\(191, 237, 210\))/);
  });

  it("help opens a shortcuts dialog", () => {
    const root = mountUI();
    (root.querySelector('[aria-label="Help"]') as HTMLButtonElement).click();
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Keyboard shortcuts");
    expect(dialog.textContent).toContain("Numbered list");
  });
});

describe("context toolbars", () => {
  it("registers via the SDK and appear in the registry", () => {
    mountUI();
    const dispose = registerContextToolbar(editor, {
      id: "acme",
      label: "Acme",
      when: () => true,
      anchor: () => null,
      items: [{ id: "b", label: "Bold", command: "format.bold" }],
    });
    expect(editor.registry.contextToolbars().map((t) => t.id)).toContain("acme");
    dispose();
    expect(editor.registry.contextToolbars().map((t) => t.id)).not.toContain("acme");
  });
});
