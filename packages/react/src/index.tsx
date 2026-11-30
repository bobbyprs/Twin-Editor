import {
  type BlockData,
  type BlockDefinition,
  createContextMenu,
  createContextToolbars,
  createEditor,
  createToolbar,
  type EditorInstance,
  type EditorOptions,
  formatShortcut,
  type SlashState,
} from "@nemotron/core";
import {
  type ComponentType,
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createRoot, type Root } from "react-dom/client";

export * from "@nemotron/core";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/* ------------------------------------------------------------------ */
/* Editor lifecycle                                                    */
/* ------------------------------------------------------------------ */

/**
 * Create an editor bound to the component lifetime. StrictMode-safe: the
 * instance is created once per mount and destroyed on unmount. Options are
 * read once; pass a `key` to the component to rebuild with new options.
 */
export function useEditor(options: EditorOptions = {}): EditorInstance | null {
  const [editor, setEditor] = useState<EditorInstance | null>(null);
  const optionsRef = useRef(options);
  useIsomorphicLayoutEffect(() => {
    const instance = createEditor(optionsRef.current);
    setEditor(instance);
    return () => {
      instance.destroy();
      setEditor(null);
    };
  }, []);
  return editor;
}

const EditorContext = createContext<EditorInstance | null>(null);

export function EditorProvider({ editor, children }: { editor: EditorInstance | null; children: ReactNode }) {
  return <EditorContext.Provider value={editor}>{children}</EditorContext.Provider>;
}

export function useCurrentEditor(): EditorInstance | null {
  return useContext(EditorContext);
}

export interface EditorContentProps {
  editor?: EditorInstance | null;
  className?: string;
  style?: CSSProperties;
}

/** The editable surface. */
export function EditorContent({ editor: explicit, className, style }: EditorContentProps) {
  const fromContext = useCurrentEditor();
  const editor = explicit ?? fromContext;
  const ref = useRef<HTMLDivElement>(null);
  useIsomorphicLayoutEffect(() => {
    if (!editor || !ref.current) return;
    return editor.mount(ref.current);
  }, [editor]);
  return <div ref={ref} className={className} style={style} />;
}

/**
 * Subscribe to derived editor state. Re-renders only when the selected
 * value changes (Object.is), so toolbars stay cheap on large documents.
 */
export function useEditorState<T>(editor: EditorInstance | null, selector: (editor: EditorInstance) => T, fallback: T): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  const cache = useRef<{ value: T } | null>(null);
  return useSyncExternalStore(
    (onChange) => {
      if (!editor) return () => {};
      cache.current = null;
      const notify = () => {
        cache.current = null;
        onChange();
      };
      const subs = [editor.on("change", notify), editor.on("selectionChange", notify), editor.registry.subscribe(notify)];
      return () => {
        for (const s of subs) s();
      };
    },
    () => {
      if (!editor) return fallback;
      const next = selectorRef.current(editor);
      if (cache.current && Object.is(cache.current.value, next)) return cache.current.value;
      cache.current = { value: next };
      return next;
    },
    () => fallback,
  );
}

export function useSlashState(editor: EditorInstance | null): SlashState | null {
  return useSyncExternalStore(
    (onChange) => (editor ? editor.slash.subscribe(onChange) : () => {}),
    () => editor?.slash.getState() ?? null,
    () => null,
  );
}

/* ------------------------------------------------------------------ */
/* Default React UI                                                    */
/* ------------------------------------------------------------------ */

/**
 * The full toolbar (buttons, list-style split buttons, block/font selects,
 * color palettes, "…" overflow) — the same accessible implementation as the
 * vanilla UI, driven by the registry, so plugin items appear automatically.
 */
export function Toolbar({ editor: explicit, className }: { editor?: EditorInstance | null; className?: string }) {
  const fromContext = useCurrentEditor();
  const editor = explicit ?? fromContext;
  const host = useRef<HTMLDivElement>(null);
  useIsomorphicLayoutEffect(() => {
    if (!editor || !host.current) return;
    return createToolbar(editor, host.current);
  }, [editor]);
  return <div ref={host} className={className} style={className ? undefined : { display: "contents" }} />;
}

let slashSeq = 0;

export function SlashMenu({ editor: explicit }: { editor?: EditorInstance | null }) {
  const fromContext = useCurrentEditor();
  const editor = explicit ?? fromContext;
  const state = useSlashState(editor);
  const [id] = useState(() => `ed-react-slash-${++slashSeq}`);
  useEffect(() => {
    const root = editor?.lexical.getRootElement();
    if (!root) return;
    if (state?.open && state.items.length) {
      root.setAttribute("aria-controls", id);
      root.setAttribute("aria-expanded", "true");
      root.setAttribute("aria-activedescendant", `${id}-${state.activeIndex}`);
    } else {
      root.setAttribute("aria-expanded", "false");
      root.removeAttribute("aria-activedescendant");
    }
  }, [editor, state, id]);
  if (!editor || !state?.open || state.items.length === 0) return null;
  const r = state.anchorRect;
  return (
    <div
      id={id}
      role="listbox"
      aria-label="Insert block"
      className="ed-slash"
      style={{ position: "fixed", left: r ? Math.max(8, r.left) : 0, top: r ? r.bottom + 6 : 0 }}
    >
      {state.items.map(({ command }, i) => (
        // biome-ignore lint/a11y/useFocusableInteractive: combobox pattern — options are reached via aria-activedescendant, focus stays in the editor
        <div
          key={command.id}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === state.activeIndex}
          className="ed-slash__item"
          onMouseDown={(e) => {
            e.preventDefault();
            editor.slash.select(i);
          }}
        >
          <span className="ed-slash__title">{command.title}</span>
          {command.description && <span className="ed-slash__desc">{command.description}</span>}
        </div>
      ))}
    </div>
  );
}

/** Batteries-included component: toolbar + content + slash menu. */
export function Editor({
  options,
  className,
  onReady,
}: {
  options?: EditorOptions;
  className?: string;
  onReady?: (editor: EditorInstance) => void;
}) {
  const editor = useEditor(options);
  const shell = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: onReady fires once per editor instance by design
  useEffect(() => {
    if (!editor || !shell.current) return;
    onReady?.(editor);
    return editor.theme.attach(shell.current);
  }, [editor]);
  // Right-click menu (Link, Image, table Cell/Row/Column…), attached to the editable root.
  useEffect(() => {
    if (!editor) return;
    let dispose: (() => void) | null = null;
    const off = editor.lexical.registerRootListener((root) => {
      dispose?.();
      if (!root) {
        dispose = null;
        return;
      }
      const menu = createContextMenu(editor, root);
      const toolbars = createContextToolbars(editor, root);
      dispose = () => {
        menu();
        toolbars();
      };
    });
    return () => {
      off();
      dispose?.();
    };
  }, [editor]);
  return (
    <EditorProvider editor={editor}>
      <div ref={shell} className={`ed-shell${className ? ` ${className}` : ""}`}>
        <Toolbar />
        <EditorContent className="ed-content" />
        <SlashMenu />
      </div>
    </EditorProvider>
  );
}

/* ------------------------------------------------------------------ */
/* React components as SDK blocks                                      */
/* ------------------------------------------------------------------ */

export interface ReactBlockProps<T extends BlockData> {
  data: Readonly<T>;
  blockId: string;
  editable: boolean;
  update(next: Partial<T> | ((prev: Readonly<T>) => T)): void;
  remove(): void;
  editor: EditorInstance;
}

export type ReactBlockDefinition<T extends BlockData> = Omit<BlockDefinition<T>, "render"> & {
  component: ComponentType<ReactBlockProps<T>>;
};

/**
 * Adapt a React component into a framework-agnostic block:
 *
 *   registerBlock(editor, reactBlock({
 *     name: "jira-card", icon: "ticket", commands: ["/jira"],
 *     defaultData: () => ({ key: "" }),
 *     component: JiraCard,
 *   }));
 */
export function reactBlock<T extends BlockData>(def: ReactBlockDefinition<T>): BlockDefinition<T> {
  const { component: Component, ...rest } = def;
  return {
    ...rest,
    render(ctx) {
      const root: Root = createRoot(ctx.container);
      const draw = (data: Readonly<T>) =>
        root.render(
          <Component
            data={data}
            blockId={ctx.blockId}
            editable={ctx.editable}
            update={ctx.update}
            remove={ctx.remove}
            editor={ctx.editor}
          />,
        );
      draw(ctx.data);
      return {
        update: draw,
        // Defer unmount: React forbids unmounting a root during another render.
        destroy: () => queueMicrotask(() => root.unmount()),
      };
    },
  };
}
