import { $getBlockById } from "@lexical/extension";
import { $anchorBlock, defineBlock, definePlugin, type EditorInstance, type EditorPlugin, Emitter } from "@nemotron/core";
import {
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $setSelection,
  type LexicalNode,
} from "lexical";
import { type AIAction, BUILTIN_ACTIONS, SYSTEM_PROMPT } from "./actions";
import { type AIProvider, type AIRequest, stream } from "./types";

export type AIStatus =
  | { state: "idle" }
  | { state: "running"; action: string; output: string }
  | { state: "done"; action: string; output: string }
  | { state: "error"; action: string; error: Error }
  | { state: "cancelled"; action: string };

export interface AIOptions {
  provider: AIProvider | (() => AIProvider);
  /** Additional or overriding actions (same id overrides a built-in). */
  actions?: AIAction[];
  /** Default target language for /translate. */
  translateTo?: string;
  /** Hard cap on characters sent to a provider. Default 24,000. */
  maxInputChars?: number;
  /**
   * Last chance to inspect/redact/deny a request (PII scrubbing, policy).
   * Return null to cancel.
   */
  beforeRequest?(request: AIRequest, context: { action: string; text: string }): AIRequest | null | Promise<AIRequest | null>;
  /** Register the AI Prompt block (/ai). Default true. */
  promptBlock?: boolean;
}

interface Point {
  key: string;
  offset: number;
  type: "text" | "element";
}

interface Target {
  text: string;
  blockKey: string;
  range: { anchor: Point; focus: Point } | null;
}

export interface AIController {
  plugin: EditorPlugin;
  run(action: string, args?: { language?: string; instruction?: string }): Promise<void>;
  cancel(): void;
  getStatus(): AIStatus;
  subscribe(fn: (status: AIStatus) => void): () => void;
  actions(): AIAction[];
}

export function createAI(options: AIOptions): AIController {
  const emitter = new Emitter<{ status: AIStatus }>();
  let status: AIStatus = { state: "idle" };
  let controller: AbortController | null = null;
  let editorRef: EditorInstance | null = null;
  const maxInput = options.maxInputChars ?? 24_000;

  const actionMap = new Map<string, AIAction>();
  for (const a of [...BUILTIN_ACTIONS, ...(options.actions ?? [])]) actionMap.set(a.id, a);

  const provider = () => (typeof options.provider === "function" ? options.provider() : options.provider);
  const setStatus = (s: AIStatus) => {
    status = s;
    emitter.emit("status", s);
  };

  function capture(editor: EditorInstance): Target | null {
    return editor.lexical.read(() => {
      const sel = $getSelection();
      if (!$isRangeSelection(sel)) return null;
      const block = $anchorBlock();
      const top = (block?.getTopLevelElement() ?? block) as LexicalNode | null;
      if (!top) return null;
      if (sel.isCollapsed()) return { text: top.getTextContent(), blockKey: top.getKey(), range: null };
      const pt = (p: typeof sel.anchor): Point => ({ key: p.key, offset: p.offset, type: p.type });
      return { text: sel.getTextContent(), blockKey: top.getKey(), range: { anchor: pt(sel.anchor), focus: pt(sel.focus) } };
    });
  }

  function apply(editor: EditorInstance, target: Target, output: string, mode: AIAction["mode"]): void {
    const text = output.trim();
    if (!text) return;
    editor.lexical.update(
      () => {
        const block = $getNodeByKey(target.blockKey);
        const insertBelow = () => {
          let after: LexicalNode | null = block ?? $getRoot().getLastChild();
          for (const para of text.split(/\n{2,}/)) {
            const p = $createParagraphNode().append($createTextNode(para.replace(/\n/g, " ")));
            if (after) after.insertAfter(p);
            else $getRoot().append(p);
            after = p;
          }
        };
        if (mode === "insertBelow" || !block) return insertBelow();

        if (target.range) {
          const sel = $createRangeSelection();
          try {
            sel.anchor.set(target.range.anchor.key, target.range.anchor.offset, target.range.anchor.type);
            sel.focus.set(target.range.focus.key, target.range.focus.offset, target.range.focus.type);
          } catch {
            return insertBelow();
          }
          // Conflict check: if the text changed while we waited, never clobber it.
          if (sel.getTextContent() !== target.text) return insertBelow();
          $setSelection(sel);
          sel.insertRawText(text);
          return;
        }
        if (block.getTextContent() !== target.text || !$isElementNode(block)) return insertBelow();
        const [first, ...rest] = text.split(/\n{2,}/);
        block.clear().append($createTextNode((first ?? "").replace(/\n/g, " ")));
        let after: LexicalNode = block;
        for (const para of rest) {
          const p = $createParagraphNode().append($createTextNode(para.replace(/\n/g, " ")));
          after.insertAfter(p);
          after = p;
        }
        block.selectEnd();
      },
      { tag: "ai" },
    );
  }

  async function execute(
    actionId: string,
    messages: AIRequest["messages"],
    text: string,
    temperature?: number,
  ): Promise<string | null> {
    controller?.abort();
    const abort = new AbortController();
    controller = abort;
    let request: AIRequest | null = {
      messages,
      signal: abort.signal,
      ...(temperature !== undefined ? { temperature } : {}),
    };
    if (options.beforeRequest) request = await options.beforeRequest(request, { action: actionId, text });
    if (!request) {
      setStatus({ state: "cancelled", action: actionId });
      return null;
    }
    let output = "";
    setStatus({ state: "running", action: actionId, output });
    try {
      for await (const delta of stream(provider(), request)) {
        output += delta;
        setStatus({ state: "running", action: actionId, output });
      }
      setStatus({ state: "done", action: actionId, output });
      return output;
    } catch (error) {
      if (abort.signal.aborted) setStatus({ state: "cancelled", action: actionId });
      else setStatus({ state: "error", action: actionId, error: error as Error });
      return null;
    } finally {
      if (controller === abort) controller = null;
    }
  }

  async function run(actionId: string, args: { language?: string; instruction?: string } = {}): Promise<void> {
    const editor = editorRef;
    if (!editor) throw new Error("[editor/ai] Add ai.plugin to createEditor({ plugins }) first.");
    const action = actionMap.get(actionId);
    if (!action) throw new Error(`[editor/ai] Unknown AI action "${actionId}".`);
    const target = capture(editor);
    if (!target || !target.text.trim()) return;
    const text = target.text.slice(0, maxInput);
    const language = args.language ?? options.translateTo;
    const output = await execute(
      action.id,
      action.messages(text, { ...args, ...(language ? { language } : {}) }),
      text,
      action.temperature,
    );
    if (output != null) apply(editor, target, output, action.mode);
  }

  const promptBlock = defineBlock<{ prompt: string; output: string }>({
    name: "ai-prompt",
    title: "AI prompt",
    description: "Ask AI to write something",
    icon: "sparkles",
    group: "AI",
    keywords: ["ai", "generate", "write", "assistant"],
    commands: ["/ai"],
    lazy: false,
    defaultData: () => ({ prompt: "", output: "" }),
    validate: (d): d is { prompt: string; output: string } =>
      typeof (d as { prompt?: unknown }).prompt === "string" && typeof (d as { output?: unknown }).output === "string",
    serializer: {
      toPlainText: (d) => d.output || "",
      toHTML: () => "",
      toMarkdown: (d) => d.output || "",
    },
    render: ({ container, data, update, remove, blockId, editor }) => {
      container.classList.add("ed-ai");
      const label = document.createElement("label");
      label.className = "ed-ai__label";
      label.textContent = "Ask AI";
      const input = document.createElement("textarea");
      input.className = "ed-ai__input";
      input.rows = 2;
      input.placeholder = "e.g. Draft an intro paragraph about our Q3 roadmap";
      input.value = data.prompt;
      const inputId = `ed-ai-${blockId}`;
      input.id = inputId;
      label.htmlFor = inputId;
      const output = document.createElement("div");
      output.className = "ed-ai__output";
      output.setAttribute("aria-live", "polite");
      output.textContent = data.output;
      const actions = document.createElement("div");
      actions.className = "ed-ai__actions";
      const button = (text: string, onClick: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.addEventListener("click", onClick);
        actions.append(b);
        return b;
      };
      const generate = button("Generate", async () => {
        const prompt = input.value.trim();
        if (!prompt) return input.focus();
        update({ prompt });
        const context = editor.export("text").slice(0, maxInput / 2);
        const result = await execute(
          "prompt",
          [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `Document context:\n<doc>\n${context}\n</doc>\n\nTask: ${prompt}` },
          ],
          prompt,
          0.7,
        );
        if (result != null) update({ prompt, output: result });
      });
      const stop = button("Stop", () => controller?.abort());
      const insert = button("Insert", () => {
        const text = output.textContent ?? "";
        editor.lexical.update(() => {
          const node = $getBlockById(blockId);
          if (!node) return;
          let after: LexicalNode = node;
          for (const para of text.trim().split(/\n{2,}/)) {
            const p = $createParagraphNode().append($createTextNode(para.replace(/\n/g, " ")));
            after.insertAfter(p);
            after = p;
          }
          node.remove();
        });
      });
      button("Discard", remove);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          generate.click();
        }
        e.stopPropagation();
      });
      const sync = (s: AIStatus) => {
        const running = s.state === "running";
        generate.disabled = running;
        stop.hidden = !running;
        insert.disabled = running || !(output.textContent ?? "").trim();
        if (s.state === "running" && s.action === "prompt") output.textContent = s.output;
        if (s.state === "error") output.textContent = `Error: ${s.error.message}`;
      };
      const unsub = emitter.on("status", sync);
      sync(status);
      container.append(label, input, actions, output);
      queueMicrotask(() => input.focus());
      return {
        update: (next) => {
          if (document.activeElement !== input) input.value = next.prompt;
          if (status.state !== "running") output.textContent = next.output;
          sync(status);
        },
        destroy: unsub,
      };
    },
  });

  const plugin = definePlugin({
    name: "@nemotron/ai",
    setup(ctx) {
      editorRef = ctx.editor;
      ctx.onDispose(() => {
        controller?.abort();
        editorRef = null;
      });
      if (options.promptBlock !== false) ctx.registerBlock(promptBlock);
      for (const action of actionMap.values()) {
        ctx.registerCommand<{ language?: string; instruction?: string } | undefined>({
          id: `ai.${action.id}`,
          label: `AI: ${action.title}`,
          run: (_editor, args) => {
            void run(action.id, args ?? {});
            return true;
          },
        });
        ctx.registerSlashCommand({
          id: `ai.${action.id}`,
          title: action.title,
          ...(action.description ? { description: action.description } : {}),
          group: "AI",
          icon: "sparkles",
          triggers: action.triggers ?? [action.id],
          keywords: ["ai"],
          run: () => void run(action.id),
        });
      }
      ctx.registerCommand({ id: "ai.cancel", label: "Cancel AI", run: () => controller?.abort() });
      ctx.registerKeyboardShortcut({ keys: "Mod-j", command: (editor) => (editor.blocks.insert("ai-prompt"), true) });
      ctx.registerMenu({
        id: "ai",
        location: "toolbar-overflow",
        items: [...actionMap.values()].map((a) => ({ id: `ai.${a.id}`, label: a.title, command: `ai.${a.id}` })),
      });
    },
  });

  return {
    plugin,
    run,
    cancel: () => controller?.abort(),
    getStatus: () => status,
    subscribe: (fn) => emitter.on("status", fn),
    actions: () => [...actionMap.values()],
  };
}

export const aiPlugin = (options: AIOptions): EditorPlugin => createAI(options).plugin;
