import { CodeNode } from "@lexical/code";
import { $isHeadingNode, $isQuoteNode } from "@lexical/rich-text";
import { $getSelectionStyleValueForProperty } from "@lexical/selection";
import { $getNearestNodeOfType } from "@lexical/utils";
import { $getSelection, $isParagraphNode, $isRangeSelection } from "lexical";
import type { EditorInstance, ToolbarChoice, ToolbarItem } from "../types";
import { $anchorBlock } from "./builtin";

const read = <T>(editor: EditorInstance, fn: () => T): T => editor.lexical.getEditorState().read(fn);

export const FONT_FAMILIES: Array<[label: string, css: string]> = [
  ["Arial", "Arial, Helvetica, sans-serif"],
  ["Georgia", "Georgia, serif"],
  ["Helvetica", "Helvetica, Arial, sans-serif"],
  ["Tahoma", "Tahoma, Verdana, sans-serif"],
  ["Times New Roman", "'Times New Roman', Times, serif"],
  ["Trebuchet MS", "'Trebuchet MS', sans-serif"],
  ["Verdana", "Verdana, Geneva, sans-serif"],
  ["Courier New", "'Courier New', Courier, monospace"],
];

export const FONT_SIZES = ["8pt", "10pt", "12pt", "14pt", "16pt", "18pt", "24pt", "36pt"];

/** TinyMCE-like default palette (7 columns × 5 rows). */
export const DEFAULT_COLORS = [
  "#bfedd2",
  "#fbeeb8",
  "#f8cac6",
  "#eccafa",
  "#c2e0f4",
  "#ffffff",
  "#e0e0e0",
  "#2dc26b",
  "#f1c40f",
  "#e03e2d",
  "#b96ad9",
  "#3598db",
  "#cccccc",
  "#999999",
  "#169179",
  "#e67e23",
  "#ba372a",
  "#843fa1",
  "#236fa1",
  "#7e8c8d",
  "#666666",
  "#0e6245",
  "#a75e1b",
  "#7a271e",
  "#4e1b5b",
  "#163e5c",
  "#34495e",
  "#333333",
  "#000000",
  "#2e3d4c",
  "#ffff00",
  "#00ffff",
  "#ff00ff",
  "#00ff00",
  "#0000ff",
];

const normFont = (v: string) => v.toLowerCase().replace(/["']/g, "").split(",")[0]!.trim();

function currentBlockFormat(editor: EditorInstance): string {
  return read(editor, () => {
    const s = $getSelection();
    if (!$isRangeSelection(s)) return "";
    if ($getNearestNodeOfType(s.anchor.getNode(), CodeNode)) return "code";
    const block = $anchorBlock();
    if ($isHeadingNode(block)) return block.getTag();
    if ($isQuoteNode(block)) return "quote";
    if ($isParagraphNode(block)) return "paragraph";
    return "";
  });
}

function currentStyle(editor: EditorInstance, prop: string): string {
  return read(editor, () => {
    const s = $getSelection();
    return $isRangeSelection(s) ? $getSelectionStyleValueForProperty(s, prop, "") : "";
  });
}

const LIST_NUMBER_STYLES: Array<[string, string, string]> = [
  ["decimal", "Default (1. 2. 3.)", "1. 2. 3."],
  ["lower-alpha", "Lower alpha", "a. b. c."],
  ["lower-greek", "Lower greek", "α. β. γ."],
  ["lower-roman", "Lower roman", "i. ii. iii."],
  ["upper-alpha", "Upper alpha", "A. B. C."],
  ["upper-roman", "Upper roman", "I. II. III."],
];
const LIST_BULLET_STYLES: Array<[string, string, string]> = [
  ["disc", "Default (disc)", "● ● ●"],
  ["circle", "Circle", "○ ○ ○"],
  ["square", "Square", "■ ■ ■"],
];

export function createDefaultToolbar(): ToolbarItem[] {
  let order = 0;
  const btn = (id: string, label: string, command: string, group: string, extra: Partial<ToolbarItem> = {}): ToolbarItem => ({
    id,
    label,
    icon: id,
    command,
    group,
    order: order++,
    ...extra,
  });

  const blockChoices: ToolbarChoice[] = [
    { id: "paragraph", label: "Paragraph", command: "block.paragraph" },
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ id: `h${n}`, label: `Heading ${n}`, command: "block.heading", args: n })),
    { id: "quote", label: "Quote", command: "block.quote" },
    { id: "code", label: "Code block", command: "block.code" },
  ];

  return [
    btn("undo", "Undo", "history.undo", "history", { shortcut: "Mod-z" }),
    btn("redo", "Redo", "history.redo", "history", { shortcut: "Mod-Shift-z" }),
    btn("blocks", "Blocks", "block.paragraph", "blocks", { type: "select", choices: blockChoices, value: currentBlockFormat }),
    btn("font-family", "Font", "format.fontFamily", "font", {
      type: "select",
      choices: [
        { id: "", label: "Default font", command: "format.fontFamily", args: null },
        ...FONT_FAMILIES.map(([label, css]) => ({ id: normFont(css), label, command: "format.fontFamily", args: css })),
      ],
      value: (e) => normFont(currentStyle(e, "font-family")),
    }),
    btn("font-size", "Font size", "format.fontSize", "font", {
      type: "select",
      choices: [
        { id: "", label: "Size", command: "format.fontSize", args: null },
        ...FONT_SIZES.map((size) => ({ id: size, label: size, command: "format.fontSize", args: size })),
      ],
      value: (e) => currentStyle(e, "font-size"),
    }),
    btn("bold", "Bold", "format.bold", "inline", { shortcut: "Mod-b" }),
    btn("italic", "Italic", "format.italic", "inline", { shortcut: "Mod-i" }),
    btn("underline", "Underline", "format.underline", "inline", { shortcut: "Mod-u" }),
    btn("strikethrough", "Strikethrough", "format.strikethrough", "inline", { shortcut: "Mod-Shift-x" }),
    btn("code", "Inline code", "format.code", "inline", { shortcut: "Mod-e" }),
    btn("forecolor", "Text color", "format.color", "color", { type: "color", colors: DEFAULT_COLORS }),
    btn("backcolor", "Background color", "format.backgroundColor", "color", { type: "color", colors: DEFAULT_COLORS }),
    btn("align-left", "Align left", "paragraph.align", "align", { shortcut: "Mod-Shift-l", args: "left" }),
    btn("align-center", "Align center", "paragraph.align", "align", { shortcut: "Mod-Shift-e", args: "center" }),
    btn("align-right", "Align right", "paragraph.align", "align", { shortcut: "Mod-Shift-r", args: "right" }),
    btn("align-justify", "Justify", "paragraph.align", "align", { shortcut: "Mod-Shift-j", args: "justify" }),
    btn("bullet", "Bullet list", "list.bullet", "list", {
      type: "split",
      shortcut: "Mod-Shift-8",
      columns: 3,
      choices: LIST_BULLET_STYLES.map(([style, label, preview]) => ({
        id: style,
        label,
        preview,
        command: "list.style",
        args: { listType: "bullet", style },
      })),
    }),
    btn("number", "Numbered list", "list.number", "list", {
      type: "split",
      shortcut: "Mod-Shift-7",
      columns: 3,
      choices: LIST_NUMBER_STYLES.map(([style, label, preview]) => ({
        id: style,
        label,
        preview,
        command: "list.style",
        args: { listType: "number", style },
      })),
    }),
    btn("check", "Checklist", "list.check", "list", { shortcut: "Mod-Shift-9" }),
    btn("outdent", "Decrease indent", "paragraph.outdent", "list"),
    btn("indent", "Increase indent", "paragraph.indent", "list"),
    btn("link", "Link", "link.edit", "insert", { shortcut: "Mod-k" }),
    btn("image", "Image", "image.properties", "insert"),
    btn("table", "Table", "table.insert", "insert", { args: { rows: 3, columns: 3 } }),
    btn("removeformat", "Clear formatting", "format.clear", "tools", { shortcut: "Mod-\\" }),
    btn("help", "Help", "help.shortcuts", "tools"),
  ];
}
