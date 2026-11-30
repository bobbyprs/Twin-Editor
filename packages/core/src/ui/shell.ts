import type { Dispose, EditorInstance } from "../types";
import { createContextMenu } from "./context-menu";
import { createContextToolbars } from "./context-toolbar";
import { createSlashMenu } from "./slash-menu";
import { createToolbar } from "./toolbar";

export interface EditorUIOptions {
  toolbar?: boolean;
  slashMenu?: boolean;
  /** Right-click menu (Link, Image, table Cell/Row/Column…). Default true. */
  contextMenu?: boolean;
  /** Floating context toolbars (e.g. the table toolbar). Default true. */
  contextToolbars?: boolean;
}

/**
 * Batteries-included vanilla UI: themed shell + toolbar + editable surface
 * + slash menu. Framework packages offer the same via components, and apps
 * can skip this entirely and build their own UI on the headless APIs.
 */
export function createEditorUI(editor: EditorInstance, container: HTMLElement, options: EditorUIOptions = {}): Dispose {
  const shell = document.createElement("div");
  shell.className = "ed-shell";
  container.append(shell);
  const detachTheme = editor.theme.attach(shell);

  const disposers: Dispose[] = [];
  if (options.toolbar !== false) disposers.push(createToolbar(editor, shell));

  const content = document.createElement("div");
  content.className = "ed-content";
  shell.append(content);
  disposers.push(editor.mount(content));

  if (options.slashMenu !== false) disposers.push(createSlashMenu(editor, content));
  if (options.contextMenu !== false) disposers.push(createContextMenu(editor, content));
  if (options.contextToolbars !== false) disposers.push(createContextToolbars(editor, content));

  return () => {
    for (const d of disposers.reverse()) d();
    detachTheme();
    shell.remove();
  };
}
