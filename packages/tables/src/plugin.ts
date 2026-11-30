import {
  $computeTableMap,
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $getTableCellNodeRect,
  $insertTableColumnAtNode,
  $insertTableColumnAtSelection,
  $insertTableRowAtNode,
  $insertTableRowAtSelection,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableSelection,
  $mergeCells,
  $unmergeCell,
  TableCellHeaderStates,
  type TableCellNode,
  type TableMapType,
  type TableNode,
  type TableRowNode,
} from "@lexical/table";
import { $findMatchingParent } from "@lexical/utils";
import { definePlugin, type EditorPlugin } from "@nemotron/core";
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  type LexicalEditor,
  type LexicalNode,
  PASTE_COMMAND,
} from "lexical";
import { densify, looksLikeGrid, parseHTMLTable, parseTSV } from "./clipboard";
import { evaluateSheet, FormulaError, formatValue } from "./formula";
import { type ColumnFilter, filterRows, type SortDirection, sortOrder } from "./grid";
import { openCellProperties, openRowProperties, openTableProperties } from "./properties";

/* ------------------------------------------------------------------ */
/* Helpers (inside read/update)                                        */
/* ------------------------------------------------------------------ */

export function $currentCell(): TableCellNode | null {
  const sel = $getSelection();
  if (!sel) return null;
  const node = $isRangeSelection(sel) || $isTableSelection(sel) ? sel.anchor.getNode() : sel.getNodes()[0];
  return node ? ($findMatchingParent(node, $isTableCellNode) as TableCellNode | null) : null;
}

export function $currentTable(): TableNode | null {
  const cell = $currentCell();
  return cell ? ($findMatchingParent(cell, $isTableNode) as TableNode | null) : null;
}

function $map(table: TableNode): TableMapType {
  const first = table.getFirstDescendant();
  const cell = first ? ($findMatchingParent(first, $isTableCellNode) as TableCellNode | null) : null;
  if (!cell) return [];
  return $computeTableMap(table, cell, cell)[0];
}

/** Text grid of a table, honouring merged cells (spanned slots are ""). */
export function $tableGrid(table: TableNode): string[][] {
  return $map(table).map((row, r) =>
    row.map((slot, c) => (slot && slot.startRow === r && slot.startColumn === c ? slot.cell.getTextContent() : "")),
  );
}

function $headerRowCount(table: TableNode): number {
  let count = 0;
  for (const row of table.getChildren()) {
    if (!$isTableRowNode(row)) break;
    const cells = row.getChildren().filter($isTableCellNode);
    if (cells.length > 0 && cells.every((c) => c.hasHeaderState(TableCellHeaderStates.ROW))) count++;
    else break;
  }
  return count;
}

function $setCellText(cell: TableCellNode, text: string): void {
  const p = $createParagraphNode();
  text.split("\n").forEach((line, i) => {
    if (i > 0) p.append($createLineBreakNode());
    if (line) p.append($createTextNode(line));
  });
  cell.clear().append(p);
}

/* ------------------------------------------------------------------ */
/* Plugin                                                              */
/* ------------------------------------------------------------------ */

export interface TablesPluginOptions {
  /** Evaluate =formulas and show results. Default true. */
  formulas?: boolean;
  /** Drag column/row borders to resize. Default true. */
  resizing?: boolean;
  /** Paste Excel/Sheets ranges into existing tables cell-by-cell. Default true. */
  gridPaste?: boolean;
}

export function tablesPlugin(options: TablesPluginOptions = {}): EditorPlugin {
  return definePlugin({
    name: "@nemotron/tables",
    setup(ctx) {
      const lexical = ctx.lexical;
      /** View-only filters keyed by table node key: filtering never edits the document. */
      const filters = new Map<string, ColumnFilter[]>();

      const update = (fn: () => void) => {
        lexical.update(fn);
        return true;
      };
      const inTable = () => lexical.getEditorState().read(() => $currentCell() !== null);
      const cmd = (id: string, label: string, run: (args: never) => boolean | void) =>
        ctx.registerCommand({ id, label, run: (_e, args: never) => run(args), isEnabled: inTable });

      cmd("table.insertRowAbove", "Insert row above", () => update(() => void $insertTableRowAtSelection(false)));
      cmd("table.insertRowBelow", "Insert row below", () => update(() => void $insertTableRowAtSelection(true)));
      cmd("table.insertColumnLeft", "Insert column left", () => update(() => void $insertTableColumnAtSelection(false)));
      cmd("table.insertColumnRight", "Insert column right", () => update(() => void $insertTableColumnAtSelection(true)));
      cmd("table.deleteRow", "Delete row", () => update($deleteTableRowAtSelection));
      cmd("table.deleteColumn", "Delete column", () => update($deleteTableColumnAtSelection));
      cmd("table.deleteTable", "Delete table", () => update(() => $currentTable()?.remove()));
      cmd("table.mergeCells", "Merge cells", () =>
        update(() => {
          const sel = $getSelection();
          if (!$isTableSelection(sel)) return;
          const cells = sel.getNodes().filter($isTableCellNode);
          if (cells.length > 1) $mergeCells(cells);
        }),
      );
      cmd("table.splitCell", "Split cell", () => update($unmergeCell));
      cmd("table.freezeColumns", "Freeze columns", (count: number) =>
        update(() => $currentTable()?.setFrozenColumns(Math.max(0, Math.floor(count ?? 1)))),
      );
      cmd("table.freezeRows", "Freeze header rows", (count: number) =>
        update(() => $currentTable()?.setFrozenRows(Math.max(0, Math.floor(count ?? 1)))),
      );
      cmd("table.toggleStriping", "Striped rows", () =>
        update(() => {
          const t = $currentTable();
          t?.setRowStriping(!t.getRowStriping());
        }),
      );
      cmd("table.toggleHeaderRow", "Header row", () =>
        update(() => {
          const t = $currentTable();
          const row = t?.getFirstChild();
          if (!$isTableRowNode(row)) return;
          for (const cell of row.getChildren().filter($isTableCellNode)) cell.toggleHeaderStyle(TableCellHeaderStates.ROW);
        }),
      );

      cmd("table.sort", "Sort by column", (args: { direction?: SortDirection; column?: number } | undefined) =>
        update(() => {
          const table = $currentTable();
          const cell = $currentCell();
          if (!table || !cell) return;
          const column = args?.column ?? $getTableCellNodeRect(cell)?.columnIndex ?? 0;
          const rows = table.getChildren().filter($isTableRowNode);
          const merged = rows.some((r) => r.getChildren().some((c) => $isTableCellNode(c) && c.getRowSpan() > 1));
          if (merged) throw new Error("[editor/tables] Cannot sort a table with vertically merged cells.");
          const headers = $headerRowCount(table);
          const grid = $tableGrid(table).slice(headers);
          const body = rows.slice(headers);
          const order = sortOrder(grid, column, args?.direction ?? "asc");
          for (const i of order) table.append(body[i]!);
        }),
      );

      cmd("table.filter", "Filter rows", (filter: Partial<ColumnFilter> | undefined) => {
        const key = lexical.getEditorState().read(() => {
          const table = $currentTable();
          const cell = $currentCell();
          if (!table || !cell) return null;
          const column = filter?.column ?? $getTableCellNodeRect(cell)?.columnIndex ?? 0;
          const list = (filters.get(table.getKey()) ?? []).filter((f) => f.column !== column);
          list.push({ column, ...(filter?.operator ? { operator: filter.operator } : {}), value: filter?.value ?? "" });
          filters.set(table.getKey(), list);
          return table.getKey();
        });
        if (key) decorate(lexical, key);
        return key !== null;
      });
      cmd("table.clearFilter", "Clear filters", () => {
        const key = lexical.getEditorState().read(() => $currentTable()?.getKey() ?? null);
        if (!key) return false;
        filters.delete(key);
        decorate(lexical, key);
        return true;
      });

      cmd("table.resizeColumn", "Resize column", (delta: number) =>
        update(() => {
          const table = $currentTable();
          const cell = $currentCell();
          if (!table || !cell) return;
          const col = $getTableCellNodeRect(cell)?.columnIndex ?? 0;
          const width = $map(table)[0]?.length ?? 0;
          const widths = [...(table.getColWidths() ?? Array.from({ length: width }, () => 120))];
          widths[col] = Math.max(40, (widths[col] ?? 120) + (delta ?? 20));
          table.setColWidths(widths);
        }),
      );
      cmd("table.setRowHeight", "Row height", (height: number | undefined) =>
        update(() => {
          const row = $findMatchingParent($currentCell() as LexicalNode, $isTableRowNode) as TableRowNode | null;
          row?.setHeight(height && height > 0 ? height : undefined);
        }),
      );

      // Keyboard-accessible resizing & structure (WCAG 2.1.1: no pointer-only features).
      ctx.registerKeyboardShortcut({ keys: "Mod-Alt-ArrowRight", command: "table.resizeColumn", args: 20 });
      ctx.registerKeyboardShortcut({ keys: "Mod-Alt-ArrowLeft", command: "table.resizeColumn", args: -20 });
      ctx.registerKeyboardShortcut({ keys: "Mod-Alt-Enter", command: "table.insertRowBelow" });

      ctx.registerCommand({
        id: "table.cellProperties",
        label: "Cell properties…",
        run: (e) => openCellProperties(e),
        isEnabled: inTable,
      });
      ctx.registerCommand({
        id: "table.rowProperties",
        label: "Row properties…",
        run: (e) => openRowProperties(e),
        isEnabled: inTable,
      });
      ctx.registerCommand({
        id: "table.properties",
        label: "Table properties…",
        run: (e) => openTableProperties(e),
        isEnabled: inTable,
      });

      const canMerge = () =>
        lexical.getEditorState().read(() => {
          const sel = $getSelection();
          return $isTableSelection(sel) && sel.getNodes().filter($isTableCellNode).length > 1;
        });
      const canSplit = () =>
        lexical.getEditorState().read(() => {
          const cell = $currentCell();
          return !!cell && (cell.getColSpan() > 1 || cell.getRowSpan() > 1);
        });

      // TinyMCE-style floating table toolbar under the current table.
      ctx.registerContextToolbar({
        id: "table",
        label: "Table",
        when: inTable,
        anchor: () => {
          const key = lexical.getEditorState().read(() => $currentTable()?.getKey() ?? null);
          const el = key ? lexical.getElementByKey(key) : null;
          return (el?.tagName === "TABLE" ? el : (el?.querySelector("table") as HTMLElement | null)) ?? el;
        },
        items: [
          { id: "t-props", label: "Table properties", icon: "table-props", command: "table.properties", group: "table" },
          { id: "t-delete", label: "Delete table", icon: "table-delete", command: "table.deleteTable", group: "table" },
          { id: "t-row-before", label: "Insert row before", icon: "row-before", command: "table.insertRowAbove", group: "row" },
          { id: "t-row-after", label: "Insert row after", icon: "row-after", command: "table.insertRowBelow", group: "row" },
          { id: "t-row-delete", label: "Delete row", icon: "row-delete", command: "table.deleteRow", group: "row" },
          {
            id: "t-col-before",
            label: "Insert column before",
            icon: "col-before",
            command: "table.insertColumnLeft",
            group: "col",
          },
          {
            id: "t-col-after",
            label: "Insert column after",
            icon: "col-after",
            command: "table.insertColumnRight",
            group: "col",
          },
          { id: "t-col-delete", label: "Delete column", icon: "col-delete", command: "table.deleteColumn", group: "col" },
        ],
      });

      // TinyMCE-style table section of the right-click menu.
      ctx.registerMenu({
        id: "table",
        location: "context",
        order: 10,
        when: inTable,
        items: [
          {
            id: "cell",
            label: "Cell",
            children: [
              { id: "cell-props", label: "Cell properties…", command: "table.cellProperties" },
              { id: "merge", label: "Merge cells", command: "table.mergeCells", isEnabled: canMerge },
              { id: "split", label: "Split cell", command: "table.splitCell", isEnabled: canSplit },
            ],
          },
          {
            id: "row",
            label: "Row",
            children: [
              { id: "row-above", label: "Insert row before", command: "table.insertRowAbove" },
              { id: "row-below", label: "Insert row after", command: "table.insertRowBelow", shortcut: "Mod-Alt-Enter" },
              { id: "del-row", label: "Delete row", command: "table.deleteRow" },
              { id: "row-sep", label: "", separator: true },
              { id: "row-props", label: "Row properties…", command: "table.rowProperties" },
              { id: "header-row", label: "Toggle header row", command: "table.toggleHeaderRow" },
            ],
          },
          {
            id: "column",
            label: "Column",
            children: [
              { id: "col-left", label: "Insert column before", command: "table.insertColumnLeft" },
              { id: "col-right", label: "Insert column after", command: "table.insertColumnRight" },
              { id: "del-col", label: "Delete column", command: "table.deleteColumn" },
              { id: "col-sep", label: "", separator: true },
              { id: "sort-asc", label: "Sort A → Z", command: "table.sort", args: { direction: "asc" } },
              { id: "sort-desc", label: "Sort Z → A", command: "table.sort", args: { direction: "desc" } },
              { id: "freeze", label: "Freeze first column", command: "table.freezeColumns", args: 1 },
              { id: "unfreeze", label: "Unfreeze columns", command: "table.freezeColumns", args: 0 },
            ],
          },
          { id: "sep", label: "", separator: true },
          { id: "table-props", label: "Table properties…", command: "table.properties" },
          { id: "del-table", label: "Delete table", command: "table.deleteTable" },
        ],
      });

      /* ---- Decoration: formulas, filters, frozen columns ---- */
      const decorate = (editor: LexicalEditor, tableKey: string) =>
        editor.getEditorState().read(() => {
          const table = $getNodeByKey(tableKey);
          if (!$isTableNode(table)) return;
          const map = $map(table);
          const grid = $tableGrid(table);
          const hasFormula = options.formulas !== false && grid.some((r) => r.some((c) => c.trimStart().startsWith("=")));
          const values = hasFormula ? evaluateSheet(grid.map((r) => r.map((c) => c.trim()))) : null;

          map.forEach((row, r) =>
            row.forEach((slot, c) => {
              if (!slot || slot.startRow !== r || slot.startColumn !== c) return;
              const dom = editor.getElementByKey(slot.cell.getKey());
              if (!dom) return;
              const raw = grid[r]?.[c]?.trim() ?? "";
              if (values && raw.startsWith("=")) {
                const v = values[r]?.[c] ?? null;
                dom.dataset.formulaResult = formatValue(v);
                dom.toggleAttribute("data-formula-error", v instanceof FormulaError);
                dom.title = `${raw} → ${formatValue(v)}`;
              } else if (dom.dataset.formulaResult !== undefined) {
                delete dom.dataset.formulaResult;
                dom.removeAttribute("data-formula-error");
                dom.removeAttribute("title");
              }
            }),
          );

          const active = filters.get(tableKey) ?? [];
          const headers = $headerRowCount(table);
          const visible = filterRows(grid.slice(headers), active);
          table
            .getChildren()
            .filter($isTableRowNode)
            .forEach((row, i) => {
              const dom = editor.getElementByKey(row.getKey());
              if (dom) dom.hidden = i >= headers && visible[i - headers] === false;
            });
          const tableDom = editor.getElementByKey(tableKey);
          tableDom?.toggleAttribute("data-filtered", active.length > 0);

          const frozen = table.getFrozenColumns();
          let left = 0;
          const firstRow = map[0] ?? [];
          for (let c = 0; c < firstRow.length; c++) {
            const width = editor.getElementByKey(firstRow[c]?.cell.getKey() ?? "")?.offsetWidth ?? 0;
            for (const row of map) {
              const slot = row[c];
              const dom = slot ? editor.getElementByKey(slot.cell.getKey()) : null;
              if (!dom) continue;
              if (c < frozen) {
                dom.classList.add("ed-td--frozen");
                dom.style.left = `${left}px`;
              } else if (dom.classList.contains("ed-td--frozen")) {
                dom.classList.remove("ed-td--frozen");
                dom.style.left = "";
              }
            }
            left += width;
          }
        });

      ctx.onDispose(
        lexical.registerUpdateListener(({ editorState, dirtyElements }) => {
          const tables = new Set<string>();
          editorState.read(() => {
            for (const key of dirtyElements.keys()) {
              const node = $getNodeByKey(key);
              if ($isTableNode(node)) tables.add(key);
            }
          });
          for (const key of tables) decorate(lexical, key);
          for (const key of filters.keys()) if (!editorState._nodeMap.has(key)) filters.delete(key);
        }),
      );

      /* ---- Grid paste from Excel / Google Sheets ---- */
      if (options.gridPaste !== false) {
        ctx.onDispose(
          lexical.registerCommand(
            PASTE_COMMAND,
            (event) => {
              if (!(event instanceof ClipboardEvent) || !event.clipboardData) return false;
              const html = event.clipboardData.getData("text/html");
              const text = event.clipboardData.getData("text/plain");
              const fromHtml = html ? parseHTMLTable(html) : null;
              const grid = fromHtml ? densify(fromHtml) : looksLikeGrid(text) ? parseTSV(text) : null;
              if (!grid || (grid.length === 1 && grid[0]!.length === 1)) return false;
              let handled = false;
              lexical.update(() => {
                handled = $pasteGrid(grid);
              });
              if (handled) event.preventDefault();
              return handled;
            },
            COMMAND_PRIORITY_CRITICAL,
          ),
        );
      }

      /* ---- Pointer resizing of columns and rows ---- */
      if (options.resizing !== false) {
        ctx.onDispose(
          lexical.registerRootListener((root, prev) => {
            prev?.removeEventListener("pointerdown", onPointerDown);
            prev?.removeEventListener("pointermove", onHover);
            root?.addEventListener("pointerdown", onPointerDown);
            root?.addEventListener("pointermove", onHover);
          }),
        );
      }

      const EDGE = 5;
      function edgeAt(e: PointerEvent): { cell: HTMLElement; axis: "col" | "row" } | null {
        const cell = (e.target as HTMLElement | null)?.closest?.("td,th") as HTMLElement | null;
        if (!cell) return null;
        const r = cell.getBoundingClientRect();
        if (Math.abs(e.clientX - r.right) <= EDGE) return { cell, axis: "col" };
        if (Math.abs(e.clientY - r.bottom) <= EDGE) return { cell, axis: "row" };
        return null;
      }
      function onHover(e: PointerEvent) {
        const root = lexical.getRootElement();
        if (!root || e.buttons) return;
        const edge = edgeAt(e);
        root.style.cursor = edge ? (edge.axis === "col" ? "col-resize" : "row-resize") : "";
      }
      function onPointerDown(e: PointerEvent) {
        const edge = edgeAt(e);
        if (!edge) return;
        e.preventDefault();
        const start = edge.axis === "col" ? e.clientX : e.clientY;
        const startSize = edge.axis === "col" ? edge.cell.offsetWidth : edge.cell.offsetHeight;
        const target = e.target as HTMLElement;
        target.setPointerCapture?.(e.pointerId);
        const onUp = (up: PointerEvent) => {
          target.removeEventListener("pointerup", onUp);
          const size = Math.max(
            edge.axis === "col" ? 40 : 24,
            startSize + ((edge.axis === "col" ? up.clientX : up.clientY) - start),
          );
          lexical.update(() => {
            const near = $getNearestNodeFromDOMNode(edge.cell);
            const node = (near ? ($findMatchingParent(near, $isTableCellNode) as TableCellNode | null) : null) ?? $currentCell();
            if (!node) return;
            if (edge.axis === "row") {
              ($findMatchingParent(node, $isTableRowNode) as TableRowNode | null)?.setHeight(size);
              return;
            }
            const table = $findMatchingParent(node, $isTableNode) as TableNode | null;
            if (!table) return;
            const col = $getTableCellNodeRect(node)?.columnIndex ?? 0;
            const span = node.getColSpan();
            const width = $map(table)[0]?.length ?? 0;
            const widths = [...(table.getColWidths() ?? Array.from({ length: width }, () => 120))];
            widths[col + span - 1] = size;
            table.setColWidths(widths);
          });
        };
        target.addEventListener("pointerup", onUp);
      }
    },
  });
}

/**
 * Paste a 2D grid starting at the caret's cell, growing the table as needed.
 * Returns false when the selection is not inside a table.
 */
export function $pasteGrid(grid: string[][]): boolean {
  const start = $currentCell();
  if (!start) return false;
  let table = $findMatchingParent(start, $isTableNode) as TableNode | null;
  if (!table) return false;
  const rect = $getTableCellNodeRect(start);
  if (!rect) return false;
  const rows = grid.length;
  const cols = Math.max(...grid.map((r) => r.length));

  // Grow rows, then columns.
  let map = $map(table);
  while (map.length < rect.rowIndex + rows) {
    const last = map[map.length - 1]!;
    $insertTableRowAtNode(last[0]!.cell, true);
    map = $map(table);
  }
  while ((map[0]?.length ?? 0) < rect.columnIndex + cols) {
    const lastCol = map[0]![map[0]!.length - 1]!.cell;
    $insertTableColumnAtNode(lastCol, true, false);
    table = $findMatchingParent(start, $isTableNode) as TableNode;
    map = $map(table);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const slot = map[rect.rowIndex + r]?.[rect.columnIndex + c];
      if (!slot || slot.startRow !== rect.rowIndex + r || slot.startColumn !== rect.columnIndex + c) continue;
      $setCellText(slot.cell, grid[r]?.[c] ?? "");
    }
  }
  return true;
}
