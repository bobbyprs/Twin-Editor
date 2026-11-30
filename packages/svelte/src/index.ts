import {
  type BlockData,
  type BlockDefinition,
  createEditor,
  createEditorUI,
  type EditorInstance,
  type EditorOptions,
  type EditorUIOptions,
} from "@nemotron/core";
import { type Component, mount, unmount } from "svelte";
import { type Readable, writable } from "svelte/store";

export * from "@nemotron/core";

export interface EditorActionParams {
  options?: EditorOptions;
  /** Render toolbar + slash menu (default true). */
  ui?: boolean | EditorUIOptions;
  onReady?: (editor: EditorInstance) => void;
  onChange?: (editor: EditorInstance) => void;
}

/**
 * Svelte action:
 *   <div use:editor={{ options, onReady: (e) => (instance = e) }} />
 * The editor lives exactly as long as the element.
 */
export function editor(node: HTMLElement, params: EditorActionParams = {}) {
  const instance = createEditor(params.options);
  const disposeUI =
    params.ui === false ? instance.mount(node) : createEditorUI(instance, node, typeof params.ui === "object" ? params.ui : {});
  let onChange = params.onChange;
  const off = instance.on("change", () => onChange?.(instance));
  params.onReady?.(instance);
  return {
    update(next: EditorActionParams) {
      onChange = next.onChange;
    },
    destroy() {
      off();
      disposeUI();
      instance.destroy();
    },
  };
}

/** A store that tracks derived editor state: `$wordCount` etc. */
export function editorState<T>(instance: EditorInstance, selector: (e: EditorInstance) => T): Readable<T> {
  const store = writable(selector(instance), (set) => {
    const refresh = () => set(selector(instance));
    const subs = [instance.on("change", refresh), instance.on("selectionChange", refresh)];
    return () => {
      for (const s of subs) s();
    };
  });
  return { subscribe: store.subscribe };
}

export interface SvelteBlockProps<T extends BlockData> {
  /** Reactive: use `$data` in the component. */
  data: Readable<T>;
  blockId: string;
  editable: boolean;
  update: (next: Partial<T> | ((prev: Readonly<T>) => T)) => void;
  remove: () => void;
  editor: EditorInstance;
}

/** Adapt a Svelte 5 component into a framework-agnostic block. */
export function svelteBlock<T extends BlockData>(
  def: Omit<BlockDefinition<T>, "render"> & { component: Component<SvelteBlockProps<T>> },
): BlockDefinition<T> {
  const { component, ...rest } = def;
  return {
    ...rest,
    render(ctx) {
      const data = writable(ctx.data as T);
      const instance = mount(component, {
        target: ctx.container,
        props: {
          data: { subscribe: data.subscribe },
          blockId: ctx.blockId,
          editable: ctx.editable,
          update: ctx.update,
          remove: ctx.remove,
          editor: ctx.editor,
        },
      });
      return {
        update: (next) => data.set(next as T),
        destroy: () => void unmount(instance),
      };
    },
  };
}
