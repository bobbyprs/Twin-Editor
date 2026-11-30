import { registerBlock } from "@nemotron/core";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Editor, type EditorInstance, type ReactBlockProps, reactBlock, useEditorState } from "../src/index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
afterEach(() => container?.remove());

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return root;
}

describe("@nemotron/react", () => {
  it("mounts a full editor with toolbar and content, and cleans up", async () => {
    let instance: EditorInstance | null = null;
    const root = render(
      <Editor options={{ initialContent: "Hello React", initialFormat: "text" }} onReady={(e) => (instance = e)} />,
    );
    await act(async () => {});
    expect(instance).not.toBeNull();
    expect(container.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(container.querySelector(".ed-root")?.textContent).toContain("Hello React");
    act(() => root.unmount());
    expect(container.querySelector(".ed-root")).toBeNull();
  });

  it("renders React components as blocks with live updates", async () => {
    function Counter({ data, update }: ReactBlockProps<{ n: number }>) {
      return (
        <button type="button" onClick={() => update({ n: data.n + 1 })}>
          n={data.n}
        </button>
      );
    }
    let instance!: EditorInstance;
    render(<Editor options={{ features: { lazyRendering: false } }} onReady={(e) => (instance = e)} />);
    await act(async () => {});
    registerBlock(instance, reactBlock({ name: "counter", defaultData: () => ({ n: 0 }), component: Counter }));
    await act(async () => {
      instance.blocks.insert("counter");
    });
    const button = () => container.querySelector(".ed-block button") as HTMLButtonElement;
    expect(button().textContent).toBe("n=0");
    await act(async () => button().click());
    expect(button().textContent).toBe("n=1");
  });

  it("useEditorState re-renders on change", async () => {
    let instance!: EditorInstance;
    function Count() {
      const [, force] = useState(0);
      void force;
      const words = useEditorState(instance, (e) => e.export("text").split(/\s+/).filter(Boolean).length, 0);
      return <output>{words}</output>;
    }
    render(<Editor onReady={(e) => (instance = e)} />);
    await act(async () => {});
    const root2 = document.createElement("div");
    container.append(root2);
    act(() => createRoot(root2).render(<Count />));
    await act(async () => instance.import("one two three", "text"));
    expect(root2.querySelector("output")?.textContent).toBe("3");
  });
});
