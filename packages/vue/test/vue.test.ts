import { registerBlock } from "@nemotron/core";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick } from "vue";
import { Editor, EditorContent, type EditorInstance, useEditor, type VueBlockProps, vueBlock } from "../src";

let host: HTMLElement;
afterEach(() => host?.remove());

const mount = (component: unknown) => {
  host = document.createElement("div");
  document.body.append(host);
  const app = createApp(component as never);
  app.mount(host);
  return app;
};
const flush = async () => {
  for (let i = 0; i < 4; i++) {
    await nextTick();
    await Promise.resolve();
  }
};

describe("@nemotron/vue", () => {
  it("useEditor + EditorContent mount and destroy with the component", async () => {
    let instance: EditorInstance | null = null;
    const app = mount(
      defineComponent({
        setup() {
          const editor = useEditor({ initialContent: "Hi Vue", initialFormat: "text" });
          return () => {
            instance = editor.value;
            return h(EditorContent, { editor: editor.value });
          };
        },
      }),
    );
    await flush();
    expect(instance).not.toBeNull();
    expect(host.querySelector(".ed-root")?.textContent).toContain("Hi Vue");
    app.unmount();
  });

  it("renders Vue components as reactive blocks", async () => {
    const Counter = defineComponent({
      props: ["data", "update"] as unknown as { data: { n: number }; update: VueBlockProps<{ n: number }>["update"] },
      setup(props: VueBlockProps<{ n: number }>) {
        return () => h("button", { type: "button", onClick: () => props.update({ n: props.data.n + 1 }) }, `n=${props.data.n}`);
      },
    });
    let instance!: EditorInstance;
    mount(
      defineComponent({
        setup: () => () =>
          h(Editor, { options: { features: { lazyRendering: false } }, onReady: (e: EditorInstance) => (instance = e) }),
      }),
    );
    await flush();
    registerBlock(instance, vueBlock({ name: "counter", defaultData: () => ({ n: 0 }), component: Counter }));
    instance.blocks.insert("counter");
    await flush();
    const button = () => host.querySelector(".ed-block button") as HTMLButtonElement;
    expect(button().textContent).toBe("n=0");
    button().click();
    await flush();
    expect(button().textContent).toBe("n=1");
  });
});
