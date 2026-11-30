import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  mergeRegister,
} from "lexical";
import { Emitter } from "../events";
import type { Registry } from "../registry";
import type { Dispose, EditorInstance, SlashApi, SlashCommand, SlashState } from "../types";
import { detectSlashQuery, matchSlashCommands } from "./matcher";

const CLOSED: SlashState = { open: false, query: "", items: [], activeIndex: 0, anchorRect: null };

interface Trigger {
  nodeKey: string;
  /** Offset of the "/" character. */
  start: number;
}

/**
 * Headless slash-menu state machine. Owns detection, ranking, keyboard
 * navigation and execution; renders nothing. A default DOM menu lives in
 * ui/slash-menu.ts and framework packages can render their own.
 */
export class SlashController implements SlashApi {
  private state: SlashState = CLOSED;
  private trigger: Trigger | null = null;
  private dismissed: string | null = null;
  private readonly emitter = new Emitter<{ change: SlashState }>();
  private readonly dispose: Dispose;

  constructor(
    private readonly lexical: LexicalEditor,
    private readonly commands: Registry<SlashCommand>,
    private readonly editor: () => EditorInstance,
  ) {
    const whenOpen = (fn: (e: KeyboardEvent | null) => void) => (event: KeyboardEvent | null) => {
      if (!this.state.open) return false;
      event?.preventDefault();
      fn(event);
      return true;
    };
    this.dispose = mergeRegister(
      lexical.registerUpdateListener(({ editorState }) => {
        if (lexical.isComposing()) return;
        editorState.read(() => this.detect());
      }),
      lexical.registerCommand(
        KEY_ARROW_DOWN_COMMAND,
        whenOpen(() => this.move(1)),
        COMMAND_PRIORITY_HIGH,
      ),
      lexical.registerCommand(
        KEY_ARROW_UP_COMMAND,
        whenOpen(() => this.move(-1)),
        COMMAND_PRIORITY_HIGH,
      ),
      lexical.registerCommand(
        KEY_ENTER_COMMAND,
        whenOpen(() => this.select()),
        COMMAND_PRIORITY_HIGH,
      ),
      lexical.registerCommand(
        KEY_TAB_COMMAND,
        whenOpen(() => this.select()),
        COMMAND_PRIORITY_HIGH,
      ),
      lexical.registerCommand(
        KEY_ESCAPE_COMMAND,
        whenOpen(() => this.close()),
        COMMAND_PRIORITY_HIGH,
      ),
      commands.subscribe(() => {
        if (this.state.open) this.setQuery(this.state.query);
      }),
    );
  }

  getState(): SlashState {
    return this.state;
  }

  subscribe(fn: (state: SlashState) => void): Dispose {
    return this.emitter.on("change", fn);
  }

  move(delta: number): void {
    const n = this.state.items.length;
    if (n === 0) return;
    this.set({ ...this.state, activeIndex: (this.state.activeIndex + delta + n) % n });
  }

  close(): void {
    if (this.trigger) this.dismissed = `${this.trigger.nodeKey}:${this.trigger.start}`;
    this.trigger = null;
    if (this.state.open) this.set(CLOSED);
  }

  select(index = this.state.activeIndex): void {
    const match = this.state.items[index];
    const trigger = this.trigger;
    if (!match || !trigger) return;
    const query = this.state.query;
    this.trigger = null;
    this.set(CLOSED);
    // Remove "/query" then run the command against the cleaned selection.
    this.lexical.update(
      () => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const node = selection.anchor.getNode();
        if (!$isTextNode(node) || node.getKey() !== trigger.nodeKey) return;
        node.spliceText(trigger.start, query.length + 1, "", true);
      },
      { discrete: true },
    );
    match.command.run(this.editor(), query);
  }

  destroy(): void {
    this.dispose();
    this.emitter.clear();
  }

  /** Runs inside an editor-state read. */
  private detect(): void {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || !selection.isCollapsed()) return this.softClose();
    const node = selection.anchor.getNode();
    if (!$isTextNode(node) || node.hasFormat("code")) return this.softClose();
    const before = node.getTextContent().slice(0, selection.anchor.offset);
    const query = detectSlashQuery(before);
    if (query === null) return this.softClose();

    const trigger = { nodeKey: node.getKey(), start: selection.anchor.offset - query.length - 1 };
    if (this.dismissed === `${trigger.nodeKey}:${trigger.start}`) return;
    this.dismissed = null;
    this.trigger = trigger;
    this.setQuery(query);
  }

  private setQuery(query: string): void {
    const editor = this.editor();
    const available = this.commands.values().filter((c) => !c.when || c.when(editor));
    const items = matchSlashCommands(available, query);
    if (items.length === 0 && query.length > 3) return this.softClose();
    const keepIndex = query === this.state.query ? this.state.activeIndex : 0;
    this.set({
      open: true,
      query,
      items,
      activeIndex: Math.min(keepIndex, Math.max(0, items.length - 1)),
      anchorRect: caretRect(),
    });
  }

  private softClose(): void {
    this.trigger = null;
    if (this.state.open) this.set(CLOSED);
  }

  private set(state: SlashState): void {
    this.state = state;
    this.emitter.emit("change", state);
  }
}

function caretRect(): SlashState["anchorRect"] {
  if (typeof window === "undefined") return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const rect = sel.getRangeAt(0).getBoundingClientRect?.();
  if (!rect) return null;
  return { top: rect.top, left: rect.left, bottom: rect.bottom, right: rect.right };
}
