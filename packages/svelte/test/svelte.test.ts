import { get } from "svelte/store";
import { describe, expect, it } from "vitest";
import { type EditorInstance, editor, editorState } from "../src";

describe("@nemotron/svelte", () => {
  it("action mounts UI and destroys with the node", () => {
    const node = document.createElement("div");
    document.body.append(node);
    let instance: EditorInstance | null = null;
    const action = editor(node, {
      options: { initialContent: "Hi Svelte", initialFormat: "text" },
      onReady: (e) => (instance = e),
    });
    expect(instance).not.toBeNull();
    expect(node.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(node.querySelector(".ed-root")?.textContent).toContain("Hi Svelte");
    action.destroy();
    expect(node.children).toHaveLength(0);
    node.remove();
  });

  it("editorState store tracks changes", async () => {
    const node = document.createElement("div");
    let instance!: EditorInstance;
    const action = editor(node, { ui: false, onReady: (e) => (instance = e) });
    const words = editorState(instance, (e) => e.export("text").split(/\s+/).filter(Boolean).length);
    const values: number[] = [];
    const unsub = words.subscribe((v) => values.push(v));
    instance.import("a b c", "text");
    await Promise.resolve();
    expect(get(words)).toBe(3);
    unsub();
    action.destroy();
  });
});
