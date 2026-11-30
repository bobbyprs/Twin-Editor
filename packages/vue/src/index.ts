import {
  type BlockData,
  type BlockDefinition,
  createEditor,
  createEditorUI,
  type EditorInstance,
  type EditorOptions,
} from "@nemotron/core";
import {
  type Component,
  createApp,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  type PropType,
  type Ref,
  ref,
  shallowReactive,
  shallowRef,
  watch,
} from "vue";

export * from "@nemotron/core";

/** Composable: editor bound to the component's lifetime. */
export function useEditor(options: EditorOptions = {}): Ref<EditorInstance | null> {
  const editor = shallowRef<EditorInstance | null>(null);
  onMounted(() => {
    editor.value = createEditor(options);
  });
  onBeforeUnmount(() => {
    editor.value?.destroy();
    editor.value = null;
  });
  return editor;
}

/** Reactive derived state, recomputed on document/selection changes. */
export function useEditorState<T>(editor: Ref<EditorInstance | null>, selector: (e: EditorInstance) => T, fallback: T): Ref<T> {
  const state = ref(fallback) as Ref<T>;
  let subs: Array<() => void> = [];
  const stop = watch(
    editor,
    (e) => {
      for (const s of subs) s();
      subs = [];
      if (!e) return;
      const refresh = () => (state.value = selector(e));
      refresh();
      subs = [e.on("change", refresh), e.on("selectionChange", refresh)];
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    stop();
    for (const s of subs) s();
  });
  return state;
}

/** The editable surface. `<EditorContent :editor="editor" />` */
export const EditorContent = defineComponent({
  name: "EditorContent",
  props: { editor: { type: Object as PropType<EditorInstance | null>, default: null } },
  setup(props) {
    const el = ref<HTMLElement | null>(null);
    let unmount: (() => void) | null = null;
    watch(
      () => [props.editor, el.value] as const,
      ([editor, node]) => {
        unmount?.();
        unmount = editor && node ? editor.mount(node) : null;
      },
      { immediate: true, flush: "post" },
    );
    onBeforeUnmount(() => unmount?.());
    return () => h("div", { ref: el });
  },
});

/** Batteries-included: `<Editor :options="{...}" @ready="..." />` with toolbar + slash menu. */
export const Editor = defineComponent({
  name: "RichEditor",
  props: { options: { type: Object as PropType<EditorOptions>, default: () => ({}) } },
  emits: { ready: (_e: EditorInstance) => true, change: (_e: EditorInstance) => true },
  setup(props, { emit }) {
    const host = ref<HTMLElement | null>(null);
    let editor: EditorInstance | null = null;
    let dispose: (() => void) | null = null;
    onMounted(() => {
      editor = createEditor(props.options);
      dispose = createEditorUI(editor, host.value!);
      editor.on("change", () => emit("change", editor!));
      emit("ready", editor);
    });
    onBeforeUnmount(() => {
      dispose?.();
      editor?.destroy();
    });
    return () => h("div", { ref: host });
  },
});

export interface VueBlockProps<T extends BlockData> {
  data: Readonly<T>;
  blockId: string;
  editable: boolean;
  update: (next: Partial<T> | ((prev: Readonly<T>) => T)) => void;
  remove: () => void;
  editor: EditorInstance;
}

/** Adapt a Vue component into a framework-agnostic block. Props are reactive. */
export function vueBlock<T extends BlockData>(
  def: Omit<BlockDefinition<T>, "render"> & { component: Component },
): BlockDefinition<T> {
  const { component, ...rest } = def;
  return {
    ...rest,
    render(ctx) {
      const props = shallowReactive<VueBlockProps<T>>({
        data: ctx.data,
        blockId: ctx.blockId,
        editable: ctx.editable,
        update: ctx.update,
        remove: ctx.remove,
        editor: ctx.editor,
      });
      const app = createApp({ render: () => h(component, props) });
      app.mount(ctx.container);
      return {
        update: (data) => {
          props.data = data;
        },
        destroy: () => app.unmount(),
      };
    },
  };
}
