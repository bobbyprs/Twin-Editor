import { $isTableCellNode, $isTableNode, type TableCellNode, type TableNode } from "@lexical/table";
import { createEditor, type EditorInstance } from "@nemotron/core";
import { $getRoot } from "lexical";
import { afterEach, describe, expect, it } from "vitest";
import {
  $pasteGrid,
  $tableGrid,
  coerceNumber,
  columnToIndex,
  compareCells,
  densify,
  evaluateSheet,
  FormulaError,
  filterRows,
  formatValue,
  indexToColumn,
  parseFormula,
  parseHTMLTable,
  parseTSV,
  sortOrder,
  tablesPlugin,
  toTSV,
} from "../src";

describe("formula engine", () => {
  const evalOne = (formula: string, grid: string[][] = [[]]) => {
    const g = grid.map((r) => [...r]);
    g[0] = [...(g[0] ?? [])];
    g[0]![10] = formula; // put formula out of the way at K1
    return evaluateSheet(g)[0]![10];
  };

  it("does arithmetic with precedence and right-assoc power", () => {
    expect(evalOne("=1+2*3")).toBe(7);
    expect(evalOne("=(1+2)*3")).toBe(9);
    expect(evalOne("=2^3^2")).toBe(512);
    expect(evalOne("=-2^2")).toBe(4);
    expect(evalOne("=10%")).toBeCloseTo(0.1);
  });

  it("resolves refs, absolute refs and ranges", () => {
    const grid = [
      ["1", "2", "3"],
      ["4", "5", "6"],
    ];
    expect(evalOne("=A1+$B$2", grid)).toBe(6);
    expect(evalOne("=SUM(A1:C2)", grid)).toBe(21);
    expect(evalOne("=AVERAGE(A1:C1)", grid)).toBe(2);
    expect(evalOne("=MAX(A1:C2)-MIN(A1:C2)", grid)).toBe(5);
    expect(evalOne("=COUNT(A1:C2)", grid)).toBe(6);
  });

  it("supports logic, text and comparison", () => {
    expect(evalOne('=IF(5>3,"yes","no")')).toBe("yes");
    expect(evalOne('="a"&"b"&1')).toBe("ab1");
    expect(evalOne("=AND(TRUE,1>0)")).toBe(true);
    expect(evalOne('=UPPER("hi")')).toBe("HI");
    expect(evalOne("=ROUND(3.14159, 2)")).toBe(3.14);
  });

  it("chains formulas across cells", () => {
    const out = evaluateSheet([["2", "=A1*10", "=B1+1"]]);
    expect(out[0]).toEqual([2, 20, 21]);
  });

  it("reports spreadsheet errors", () => {
    expect(evalOne("=1/0")).toEqual(new FormulaError("#DIV/0!"));
    expect(evalOne("=NOPE(1)")).toEqual(new FormulaError("#NAME?"));
    expect(evalOne("=Z99")).toEqual(new FormulaError("#REF!"));
    expect(evalOne("=1+")).toEqual(new FormulaError("#ERROR!"));
    expect(formatValue(evalOne('="x"+1') ?? null)).toBe("#VALUE!");
  });

  it("detects cycles instead of hanging", () => {
    const out = evaluateSheet([["=B1", "=A1"]]);
    expect(out[0]![0]).toBeInstanceOf(FormulaError);
    expect((out[0]![0] as FormulaError).code).toBe("#CYCLE!");
  });

  it("never evaluates JavaScript", () => {
    expect(() => parseFormula("constructor.constructor('alert(1)')()")).toThrow();
  });

  it("coerces numbers like a spreadsheet", () => {
    expect(coerceNumber("1,234.5")).toBe(1234.5);
    expect(coerceNumber("$5")).toBe(5);
    expect(coerceNumber("12%")).toBeCloseTo(0.12);
    expect(coerceNumber("12 apples")).toBeNull();
  });

  it("converts column letters", () => {
    expect(columnToIndex("A")).toBe(0);
    expect(columnToIndex("AA")).toBe(26);
    expect(indexToColumn(27)).toBe("AB");
  });
});

describe("clipboard", () => {
  it("parses Excel/Sheets TSV with quoted tabs and newlines", () => {
    const tsv = 'Name\tNote\r\nAda\t"multi\nline"\r\nBob\t"has ""quotes"" and\ttab"\r\n';
    expect(parseTSV(tsv)).toEqual([
      ["Name", "Note"],
      ["Ada", "multi\nline"],
      ["Bob", 'has "quotes" and\ttab'],
    ]);
    expect(parseTSV(toTSV(parseTSV(tsv)))).toEqual(parseTSV(tsv));
  });

  it("parses HTML tables with spans and strips scripts", () => {
    const html = `<table><tr><th colspan="2">Head<script>x()</script></th></tr><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>`;
    const rows = parseHTMLTable(html)!;
    expect(rows[0]![0]).toEqual({ text: "Head", colspan: 2, header: true });
    expect(densify(rows)).toEqual([
      ["Head", ""],
      ["A", "B"],
      ["", "C"],
    ]);
  });
});

describe("sort & filter", () => {
  it("sorts numbers numerically, text naturally, blanks last", () => {
    const rows = [["10"], ["item 10"], [""], ["2"], ["item 2"]];
    expect(sortOrder(rows, 0, "asc").map((i) => rows[i]![0])).toEqual(["2", "10", "item 2", "item 10", ""]);
    expect(compareCells("b", "a", "desc")).toBeLessThan(0);
  });

  it("filters with operators", () => {
    const rows = [
      ["apple", "3"],
      ["pear", "10"],
      ["plum", ""],
    ];
    expect(filterRows(rows, [{ column: 0, value: "p" }])).toEqual([true, true, true]);
    expect(filterRows(rows, [{ column: 1, operator: "gt", value: "5" }])).toEqual([false, true, false]);
    expect(filterRows(rows, [{ column: 1, operator: "empty" }])).toEqual([false, false, true]);
  });
});

describe("tables plugin", () => {
  let editor: EditorInstance;
  afterEach(() => editor?.destroy());

  const setup = (rows: number, columns: number) => {
    editor = createEditor({ plugins: [tablesPlugin()] });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    editor.exec("table.insert", { rows, columns, headerRow: false });
    // caret into the first cell
    editor.lexical.update(
      () => {
        const table = $getRoot().getChildren().find($isTableNode) as TableNode;
        (table.getFirstDescendant() as unknown as { selectStart(): void }).selectStart?.();
        const cell = (table.getFirstChild() as TableNode | null)?.getFirstChild();
        if ($isTableCellNode(cell)) cell.selectStart();
      },
      { discrete: true },
    );
  };
  const grid = () => editor.lexical.read(() => $tableGrid($getRoot().getChildren().find($isTableNode) as TableNode));

  it("pastes a spreadsheet range into a table, growing it", () => {
    setup(2, 2);
    editor.lexical.update(
      () =>
        void $pasteGrid([
          ["a", "b", "c"],
          ["1", "2", "3"],
          ["x", "y", "z"],
        ]),
      { discrete: true },
    );
    expect(grid()).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
      ["x", "y", "z"],
    ]);
  });

  it("sorts rows by the caret's column", () => {
    setup(3, 1);
    editor.lexical.update(() => void $pasteGrid([["banana"], ["apple"], ["cherry"]]), { discrete: true });
    editor.lexical.update(
      () => {
        const table = $getRoot().getChildren().find($isTableNode) as TableNode;
        const cell = (table.getFirstChild() as TableNode | null)?.getFirstChild() as TableCellNode;
        cell.selectStart();
      },
      { discrete: true },
    );
    editor.exec("table.sort", { direction: "asc" });
    expect(grid().map((r) => r[0])).toEqual(["apple", "banana", "cherry"]);
  });

  it("adds rows and columns and freezes columns", () => {
    setup(2, 2);
    editor.exec("table.insertRowBelow");
    editor.exec("table.insertColumnRight");
    expect(grid()).toHaveLength(3);
    expect(grid()[0]).toHaveLength(3);
    editor.exec("table.freezeColumns", 2);
    expect(editor.lexical.read(() => ($getRoot().getChildren().find($isTableNode) as TableNode).getFrozenColumns())).toBe(2);
  });

  it("shows formula results on mounted cells", async () => {
    setup(1, 3);
    const root = document.createElement("div");
    document.body.append(root);
    editor.mount(root);
    editor.lexical.update(() => void $pasteGrid([["2", "3", "=A1*B1"]]), { discrete: true });
    await Promise.resolve();
    const cells = root.querySelectorAll("td,th");
    expect((cells[2] as HTMLElement).dataset.formulaResult).toBe("6");
    root.remove();
  });
});
