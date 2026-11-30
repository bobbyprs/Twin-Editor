import { $createCodeNode, $isCodeNode, CodeNode } from "@lexical/code";
import { INSERT_HORIZONTAL_RULE_COMMAND } from "@lexical/extension";
import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import {
  $isListNode,
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListNode,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode, type HeadingTagType } from "@lexical/rich-text";
import { $getSelectionStyleValueForProperty, $patchStyleText, $setBlocksType } from "@lexical/selection";
import { INSERT_TABLE_COMMAND } from "@lexical/table";
import { $findMatchingParent, $getNearestNodeOfType } from "@lexical/utils";
import {
  $createParagraphNode,
  $getSelection,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $setState,
  type ElementFormatType,
  type ElementNode,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  type LexicalNode,
  OUTDENT_CONTENT_COMMAND,
  REDO_COMMAND,
  type TextFormatType,
  UNDO_COMMAND,
} from "lexical";
import { $createCalloutNode, $isCalloutNode, type CalloutVariant } from "../blocks/callout-node";
import { sanitizeUrl } from "../security/url";
import { $getElementStyle, elementStyleState } from "../serialization/html-fidelity";
import type { CommandDefinition, EditorInstance } from "../types";

/* ------------------------------------------------------------------ */
/* Selection helpers (call inside read/update)                         */
/* ------------------------------------------------------------------ */

function $blockOf(node: LexicalNode): ElementNode | null {
  return $findMatchingParent(
    node,
    (n): n is ElementNode => $isElementNode(n) && !n.isInline() && !$isRootOrShadowRoot(n),
  ) as ElementNode | null;
}

/** Distinct block elements touched by the selection. */
export function $selectedBlocks(): ElementNode[] {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return [];
  const out = new Map<string, ElementNode>();
  const nodes = selection.isCollapsed() ? [selection.anchor.getNode()] : selection.getNodes();
  for (const node of nodes) {
    const block = $blockOf(node);
    if (block) out.set(block.getKey(), block);
  }
  return [...out.values()];
}

/** The block containing the selection anchor. */
export function $anchorBlock(): ElementNode | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  return $blockOf(selection.anchor.getNode());
}

function $topLevelOfAnchor(): LexicalNode | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const anchor = selection.anchor.getNode();
  return anchor.getTopLevelElement() ?? anchor;
}

function mergeStyle(style: string, prop: string, value: string | null): string {
  const decls = style
    .split(";")
    .map((d) => d.trim())
    .filter((d) => d && !d.toLowerCase().startsWith(`${prop}:`));
  if (value) decls.push(`${prop}: ${value}`);
  return decls.join("; ");
}

/* ------------------------------------------------------------------ */
/* Command factories                                                   */
/* ------------------------------------------------------------------ */

const read = <T>(editor: EditorInstance, fn: () => T): T => editor.lexical.getEditorState().read(fn);
const update = (editor: EditorInstance, fn: () => void) => editor.lexical.update(fn);

function textFormat(id: string, format: TextFormatType, label: string): CommandDefinition {
  return {
    id,
    label,
    run: (editor) => editor.lexical.dispatchCommand(FORMAT_TEXT_COMMAND, format),
    isActive: (editor) =>
      read(editor, () => {
        const s = $getSelection();
        return $isRangeSelection(s) && s.hasFormat(format);
      }),
  };
}

function textStyle(id: string, prop: string, label: string): CommandDefinition<string | null> {
  return {
    id,
    label,
    run: (editor, value) =>
      update(editor, () => {
        const s = $getSelection();
        if ($isRangeSelection(s)) $patchStyleText(s, { [prop]: value ?? null });
      }),
    isActive: (editor) =>
      read(editor, () => {
        const s = $getSelection();
        return $isRangeSelection(s) && $getSelectionStyleValueForProperty(s, prop, "") !== "";
      }),
  };
}

function blockStyle(id: string, prop: string, label: string): CommandDefinition<string | null> {
  return {
    id,
    label,
    run: (editor, value) =>
      update(editor, () => {
        for (const block of $selectedBlocks()) {
          const next = mergeStyle($getElementStyle(block), prop, value ?? null);
          $setState(block, elementStyleState, next);
        }
      }),
  };
}

/** Exposed so other packages (e.g. markdown shortcuts) can reuse it. */
export function $toggleCallout(variant: CalloutVariant): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  const existing = $findMatchingParent(selection.anchor.getNode(), $isCalloutNode);
  if ($isCalloutNode(existing)) {
    if (existing.getVariant() !== variant) {
      existing.setVariant(variant);
      return;
    }
    existing.collapseAtStart(selection);
    return;
  }
  const tops = new Map<string, LexicalNode>();
  const nodes = selection.isCollapsed() ? [selection.anchor.getNode()] : selection.getNodes();
  for (const n of nodes) {
    const top = n.getTopLevelElement();
    if (top) tops.set(top.getKey(), top);
  }
  const blocks = [...tops.values()];
  const first = blocks[0];
  if (!first) return;
  const callout = $createCalloutNode(variant);
  first.insertBefore(callout);
  callout.append(...blocks);
  if (callout.getChildrenSize() === 0) callout.append($createParagraphNode());
}

export function createBuiltinCommands(): CommandDefinition<never>[] {
  const commands: CommandDefinition<any>[] = [
    // Inline marks
    textFormat("format.bold", "bold", "Bold"),
    textFormat("format.italic", "italic", "Italic"),
    textFormat("format.underline", "underline", "Underline"),
    textFormat("format.strikethrough", "strikethrough", "Strikethrough"),
    textFormat("format.code", "code", "Inline code"),
    textFormat("format.superscript", "superscript", "Superscript"),
    textFormat("format.subscript", "subscript", "Subscript"),
    textFormat("format.highlight", "highlight", "Highlight"),
    textStyle("format.fontFamily", "font-family", "Font family"),
    textStyle("format.fontSize", "font-size", "Font size"),
    textStyle("format.color", "color", "Text color"),
    textStyle("format.backgroundColor", "background-color", "Background color"),
    {
      id: "format.clear",
      label: "Clear formatting",
      run: (editor) =>
        update(editor, () => {
          const s = $getSelection();
          if (!$isRangeSelection(s)) return;
          for (const node of s.extract()) {
            if ("setFormat" in node && "setStyle" in node && node.getType() === "text") {
              (node as unknown as { setFormat(f: number): void; setStyle(s: string): void }).setFormat(0);
              (node as unknown as { setStyle(s: string): void }).setStyle("");
            }
          }
        }),
    },

    // Paragraph-level
    {
      id: "paragraph.align",
      label: "Align",
      run: (editor, align: ElementFormatType) => editor.lexical.dispatchCommand(FORMAT_ELEMENT_COMMAND, align),
      isActive: (editor, align?: ElementFormatType) =>
        read(editor, () => {
          const format = $anchorBlock()?.getFormatType() || "left";
          return align == null ? format !== "left" : format === align || (align === "left" && format === "start");
        }),
    },
    blockStyle("paragraph.lineHeight", "line-height", "Line height"),
    {
      id: "paragraph.indent",
      label: "Indent",
      run: (editor) => editor.lexical.dispatchCommand(INDENT_CONTENT_COMMAND, undefined),
    },
    {
      id: "paragraph.outdent",
      label: "Outdent",
      run: (editor) => editor.lexical.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined),
    },
    {
      id: "paragraph.direction",
      label: "Text direction",
      run: (editor, dir: "ltr" | "rtl" | null) =>
        update(editor, () => {
          for (const block of $selectedBlocks()) block.setDirection(dir ?? null);
        }),
    },

    // Block types
    {
      id: "block.paragraph",
      label: "Text",
      run: (editor) =>
        update(editor, () => {
          const s = $getSelection();
          if ($isRangeSelection(s)) $setBlocksType(s, () => $createParagraphNode());
        }),
      isActive: (editor) => read(editor, () => $isParagraphNode($anchorBlock())),
    },
    {
      id: "block.heading",
      label: "Heading",
      run: (editor, level: number = 1) =>
        update(editor, () => {
          const s = $getSelection();
          const tag = `h${Math.min(6, Math.max(1, Math.round(level)))}` as HeadingTagType;
          if ($isRangeSelection(s)) $setBlocksType(s, () => $createHeadingNode(tag));
        }),
      isActive: (editor, level?: number) =>
        read(editor, () => {
          const block = $anchorBlock();
          return $isHeadingNode(block) && (level == null || block.getTag() === `h${level}`);
        }),
    },
    {
      id: "block.quote",
      label: "Quote",
      run: (editor) =>
        update(editor, () => {
          const s = $getSelection();
          if ($isRangeSelection(s)) $setBlocksType(s, () => $createQuoteNode());
        }),
      isActive: (editor) => read(editor, () => $isQuoteNode($anchorBlock())),
    },
    {
      id: "block.code",
      label: "Code block",
      run: (editor, language?: string) =>
        update(editor, () => {
          const s = $getSelection();
          if ($isRangeSelection(s)) $setBlocksType(s, () => $createCodeNode(language));
        }),
      isActive: (editor) =>
        read(editor, () => {
          const s = $getSelection();
          return $isRangeSelection(s) && $isCodeNode($getNearestNodeOfType(s.anchor.getNode(), CodeNode));
        }),
    },
    {
      id: "block.callout",
      label: "Callout",
      run: (editor, variant: CalloutVariant = "info") => update(editor, () => $toggleCallout(variant)),
      isActive: (editor) =>
        read(editor, () => {
          const s = $getSelection();
          return $isRangeSelection(s) && $findMatchingParent(s.anchor.getNode(), $isCalloutNode) !== null;
        }),
    },
    {
      id: "block.insert",
      label: "Insert block",
      run: (editor, args: { name: string; data?: Record<string, unknown> }) => {
        editor.blocks.insert(args.name, args.data);
      },
    },
    {
      id: "block.moveUp",
      label: "Move block up",
      run: (editor) => moveAnchorBlock(editor, -1),
    },
    {
      id: "block.moveDown",
      label: "Move block down",
      run: (editor) => moveAnchorBlock(editor, 1),
    },

    // Lists
    {
      id: "list.bullet",
      label: "Bulleted list",
      run: (editor) => toggleList(editor, "bullet"),
      isActive: (editor) => listTypeAtAnchor(editor) === "bullet",
    },
    {
      id: "list.number",
      label: "Numbered list",
      run: (editor) => toggleList(editor, "number"),
      isActive: (editor) => listTypeAtAnchor(editor) === "number",
    },
    {
      id: "list.check",
      label: "Checklist",
      run: (editor) => toggleList(editor, "check"),
      isActive: (editor) => listTypeAtAnchor(editor) === "check",
    },

    {
      id: "list.style",
      label: "List style",
      run: (editor, args: { listType: "bullet" | "number"; style: string }) => {
        if (listTypeAtAnchor(editor) !== args.listType) toggleList(editor, args.listType);
        update(editor, () => {
          const s = $getSelection();
          if (!$isRangeSelection(s)) return;
          const list = $getNearestNodeOfType(s.anchor.getNode(), ListNode);
          if (!list) return;
          const next = mergeStyle($getElementStyle(list), "list-style-type", args.style || null);
          $setState(list, elementStyleState, next);
        });
      },
      isActive: (editor, args?: { listType: "bullet" | "number"; style: string }) =>
        read(editor, () => {
          const s = $getSelection();
          if (!$isRangeSelection(s)) return false;
          const list = $getNearestNodeOfType(s.anchor.getNode(), ListNode);
          if (!list || (args && list.getListType() !== args.listType)) return false;
          if (!args) return true;
          const style = /list-style-type:\s*([\w-]+)/.exec($getElementStyle(list))?.[1] ?? "";
          return style === args.style;
        }),
    },

    // History
    { id: "history.undo", label: "Undo", run: (editor) => editor.lexical.dispatchCommand(UNDO_COMMAND, undefined) },
    { id: "history.redo", label: "Redo", run: (editor) => editor.lexical.dispatchCommand(REDO_COMMAND, undefined) },

    // Inserts
    {
      id: "link.toggle",
      label: "Link",
      run: (editor, url: string | null) => {
        if (url == null) return editor.lexical.dispatchCommand(TOGGLE_LINK_COMMAND, null);
        const safe = sanitizeUrl(url);
        if (!safe) return false;
        return editor.lexical.dispatchCommand(TOGGLE_LINK_COMMAND, { url: safe, rel: "noopener noreferrer" });
      },
    },
    {
      id: "table.insert",
      label: "Table",
      run: (editor, args: { rows?: number; columns?: number; headerRow?: boolean } = {}) =>
        editor.lexical.dispatchCommand(INSERT_TABLE_COMMAND, {
          rows: String(args.rows ?? 3),
          columns: String(args.columns ?? 3),
          includeHeaders: args.headerRow === false ? false : { rows: true, columns: false },
        }),
    },
    {
      id: "insert.divider",
      label: "Divider",
      run: (editor) => editor.lexical.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, undefined),
    },
  ];
  return commands as CommandDefinition<never>[];
}

function listTypeAtAnchor(editor: EditorInstance): string | null {
  return read(editor, () => {
    const s = $getSelection();
    if (!$isRangeSelection(s)) return null;
    const list = $getNearestNodeOfType(s.anchor.getNode(), ListNode);
    return $isListNode(list) ? list.getListType() : null;
  });
}

function toggleList(editor: EditorInstance, type: "bullet" | "number" | "check"): void {
  if (listTypeAtAnchor(editor) === type) {
    editor.lexical.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    return;
  }
  const cmd =
    type === "bullet"
      ? INSERT_UNORDERED_LIST_COMMAND
      : type === "number"
        ? INSERT_ORDERED_LIST_COMMAND
        : INSERT_CHECK_LIST_COMMAND;
  editor.lexical.dispatchCommand(cmd, undefined);
}

function moveAnchorBlock(editor: EditorInstance, delta: number): boolean {
  let moved = false;
  update(editor, () => {
    const top = $topLevelOfAnchor();
    if (!top) return;
    const sibling = delta < 0 ? top.getPreviousSibling() : top.getNextSibling();
    if (!sibling) return;
    if (delta < 0) sibling.insertBefore(top);
    else sibling.insertAfter(top);
    moved = true;
  });
  return moved;
}
