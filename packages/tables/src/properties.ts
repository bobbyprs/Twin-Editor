import {
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableSelection,
  type TableCellNode,
  type TableNode,
  type TableRowNode,
} from "@lexical/table";
import { $findMatchingParent } from "@lexical/utils";
import {
  $getElementStyle,
  type DialogField,
  type EditorInstance,
  elementStyleState,
  layoutTableState,
  openDialog,
} from "@nemotron/core";
import {
  $getSelection,
  $getState,
  $isRangeSelection,
  $setSelection,
  $setState,
  type BaseSelection,
  type LexicalNode,
} from "lexical";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function parseCss(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of css.split(";")) {
    const i = decl.indexOf(":");
    if (i > 0) out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim();
  }
  return out;
}

/** Apply CSS updates to a node's presentational style; null/"" removes a property. */
export function $applyCss(node: LexicalNode, updates: Record<string, string | null>): void {
  $setState(node, elementStyleState, (prev) => {
    const props = parseCss(prev);
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === "") delete props[k];
      else props[k] = v;
    }
    return Object.entries(props)
      .map(([k, v]) => `${k}: ${v}`)
      .join("; ");
  });
}

const px = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return `${s}px`;
  return /^\d+(\.\d+)?(px|%|em|rem|pt)$/.test(s) ? s : null;
};
const unpx = (v: string | undefined) => (v ?? "").replace(/px$/, "");
const color = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i.test(s) ? s : null;
};

function $anchorNode(): LexicalNode | null {
  const sel = $getSelection();
  if ($isRangeSelection(sel) || $isTableSelection(sel)) return sel.anchor.getNode();
  return sel?.getNodes()[0] ?? null;
}

export function $selectedCells(): TableCellNode[] {
  const sel = $getSelection();
  if ($isTableSelection(sel)) return sel.getNodes().filter($isTableCellNode);
  const node = $anchorNode();
  const cell = node ? ($findMatchingParent(node, $isTableCellNode) as TableCellNode | null) : null;
  return cell ? [cell] : [];
}

function $tableOf(node: LexicalNode | null): TableNode | null {
  return node ? ($findMatchingParent(node, $isTableNode) as TableNode | null) : null;
}

function $allCells(table: TableNode): TableCellNode[] {
  return table
    .getChildren()
    .filter($isTableRowNode)
    .flatMap((row) => row.getChildren().filter($isTableCellNode));
}

const saveSelection = (editor: EditorInstance): BaseSelection | null =>
  editor.lexical.read(() => $getSelection()?.clone() ?? null);

const ALIGN_OPTIONS = [
  { value: "", label: "Default" },
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
  { value: "justify", label: "Justify" },
];
const VALIGN_OPTIONS = [
  { value: "", label: "Default" },
  { value: "top", label: "Top" },
  { value: "middle", label: "Middle" },
  { value: "bottom", label: "Bottom" },
];
const BORDER_STYLES = ["", "solid", "dashed", "dotted", "double", "none"].map((v) => ({
  value: v,
  label: v ? v[0]!.toUpperCase() + v.slice(1) : "Default",
}));

/* ------------------------------------------------------------------ */
/* Cell properties                                                     */
/* ------------------------------------------------------------------ */

export function openCellProperties(editor: EditorInstance): void {
  const saved = saveSelection(editor);
  const current = editor.lexical.read(() => {
    const cells = $selectedCells();
    return cells.length ? { count: cells.length, css: parseCss($getElementStyle(cells[0]!)) } : null;
  });
  if (!current) return;
  const c = current.css;
  const fields: DialogField[] = [
    { name: "width", label: "Width", value: unpx(c.width), placeholder: "auto", inline: true },
    { name: "height", label: "Height", value: unpx(c.height), placeholder: "auto" },
    { name: "padding", label: "Padding (px)", value: unpx(c.padding), placeholder: "default", inline: true },
    { name: "background", label: "Background", type: "color", value: c["background-color"] ?? "" },
    {
      name: "align",
      label: "Horizontal align",
      type: "select",
      options: ALIGN_OPTIONS,
      value: c["text-align"] ?? "",
      inline: true,
    },
    { name: "valign", label: "Vertical align", type: "select", options: VALIGN_OPTIONS, value: c["vertical-align"] ?? "" },
    { name: "borderWidth", label: "Border width (px)", type: "number", min: 0, value: unpx(c["border-width"]), inline: true },
    {
      name: "borderStyle",
      label: "Border style",
      type: "select",
      options: BORDER_STYLES,
      value: c["border-style"] ?? "",
      inline: true,
    },
    { name: "borderColor", label: "Border color", type: "color", value: c["border-color"] ?? "" },
  ];
  openDialog({
    editor,
    title: current.count > 1 ? `Cell properties (${current.count} cells)` : "Cell properties",
    fields,
    onSubmit: (v) => {
      editor.lexical.update(() => {
        if (saved) $setSelection(saved.clone());
        const bw = String(v.borderWidth);
        for (const cell of $selectedCells()) {
          $applyCss(cell, {
            width: px(v.width),
            height: px(v.height),
            padding: px(v.padding),
            "background-color": color(v.background),
            "text-align": String(v.align) || null,
            "vertical-align": String(v.valign) || null,
            border: null,
            "border-width": bw === "" ? null : `${Number(bw) || 0}px`,
            "border-style": String(v.borderStyle) || (bw && Number(bw) > 0 ? "solid" : null),
            "border-color": color(v.borderColor),
          });
        }
      });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Row properties                                                      */
/* ------------------------------------------------------------------ */

export function openRowProperties(editor: EditorInstance): void {
  const saved = saveSelection(editor);
  const css = editor.lexical.read(() => {
    const node = $anchorNode();
    const row = node ? ($findMatchingParent(node, $isTableRowNode) as TableRowNode | null) : null;
    return row ? parseCss($getElementStyle(row)) : null;
  });
  if (!css) return;
  openDialog({
    editor,
    title: "Row properties",
    fields: [
      { name: "height", label: "Height", value: unpx(css.height), placeholder: "auto", inline: true },
      { name: "valign", label: "Vertical align", type: "select", options: VALIGN_OPTIONS, value: css["vertical-align"] ?? "" },
      { name: "background", label: "Background", type: "color", value: css["background-color"] ?? "" },
    ],
    onSubmit: (v) => {
      editor.lexical.update(() => {
        if (saved) $setSelection(saved.clone());
        const rows = new Set<TableRowNode>();
        for (const cell of $selectedCells()) {
          const row = cell.getParent();
          if ($isTableRowNode(row)) rows.add(row);
        }
        for (const row of rows) {
          $applyCss(row, {
            height: px(v.height),
            "vertical-align": String(v.valign) || null,
            "background-color": color(v.background),
          });
        }
      });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Table properties                                                    */
/* ------------------------------------------------------------------ */

export function openTableProperties(editor: EditorInstance): void {
  const saved = saveSelection(editor);
  const current = editor.lexical.read(() => {
    const table = $tableOf($anchorNode());
    if (!table) return null;
    const css = parseCss($getElementStyle(table));
    const firstCell = parseCss($getElementStyle($allCells(table)[0] ?? table));
    const layout = $getState(table, layoutTableState);
    const align =
      css["margin-left"] === "auto" && css["margin-right"] === "auto" ? "center" : css["margin-left"] === "auto" ? "right" : "";
    return {
      width: unpx(css.width),
      spacing: unpx(css["border-spacing"]),
      padding: unpx(firstCell.padding),
      border: layout ? "0" : unpx(firstCell["border-width"]) || "1",
      borderColor: firstCell["border-color"] ?? "",
      background: css["background-color"] ?? "",
      align,
    };
  });
  if (!current) return;
  openDialog({
    editor,
    title: "Table properties",
    fields: [
      { name: "width", label: "Width", value: current.width, placeholder: "auto, 600 or 100%", inline: true },
      { name: "align", label: "Alignment", type: "select", options: ALIGN_OPTIONS.slice(0, 4), value: current.align },
      { name: "padding", label: "Cell padding (px)", type: "number", min: 0, value: current.padding, inline: true },
      { name: "spacing", label: "Cell spacing (px)", type: "number", min: 0, value: current.spacing },
      {
        name: "border",
        label: "Border width (px)",
        type: "number",
        min: 0,
        value: current.border,
        help: "0 makes a layout table (no borders; dashed guides only while editing).",
        inline: true,
      },
      { name: "borderColor", label: "Border color", type: "color", value: current.borderColor },
      { name: "background", label: "Background", type: "color", value: current.background },
    ],
    onSubmit: (v) => {
      editor.lexical.update(() => {
        if (saved) $setSelection(saved.clone());
        const table = $tableOf($anchorNode());
        if (!table) return;
        const spacing = String(v.spacing);
        const align = String(v.align);
        $applyCss(table, {
          width: px(v.width),
          "background-color": color(v.background),
          "border-collapse": spacing === "" ? null : "separate",
          "border-spacing": spacing === "" ? null : `${Number(spacing) || 0}px`,
          "margin-left": align === "center" || align === "right" ? "auto" : null,
          "margin-right": align === "center" ? "auto" : null,
        });
        const border = Number(v.border) || 0;
        $setState(table, layoutTableState, border === 0);
        const padding = String(v.padding);
        for (const cell of $allCells(table)) {
          $applyCss(cell, {
            ...(padding === "" ? {} : { padding: `${Number(padding) || 0}px` }),
            border: border > 0 ? `${border}px solid ${color(v.borderColor) ?? "currentColor"}` : null,
            "border-width": null,
            "border-style": null,
            "border-color": null,
          });
        }
      });
    },
  });
}
