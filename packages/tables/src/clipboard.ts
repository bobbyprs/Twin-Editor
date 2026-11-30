import { sanitizeHtml } from "@nemotron/core";

export interface GridCell {
  text: string;
  colspan?: number;
  rowspan?: number;
  header?: boolean;
}

/**
 * Parse tab-separated values as produced by Excel, Google Sheets, Numbers
 * and LibreOffice: quoted fields may contain tabs, newlines and "" escapes.
 */
export function parseTSV(input: string): string[][] {
  const text = input.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let i = 0;
  let quoted = false;
  while (i < text.length) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 2;
        continue;
      }
      if (ch === '"') {
        quoted = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      quoted = true;
      i++;
    } else if (ch === "\t") {
      row.push(field);
      field = "";
      i++;
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else {
      field += ch;
      i++;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
}

export function toTSV(grid: readonly (readonly string[])[]): string {
  return grid.map((r) => r.map((c) => (/[\t\n"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join("\t")).join("\n");
}

/** True when plain text looks like a multi-cell grid rather than prose. */
export function looksLikeGrid(text: string): boolean {
  return text.includes("\t");
}

/**
 * Extract the first table from clipboard HTML (Excel, Sheets, Word, web).
 * Input is sanitized first; spans are preserved.
 */
export function parseHTMLTable(html: string): GridCell[][] | null {
  const clean = sanitizeHtml(html);
  const doc = new DOMParser().parseFromString(clean, "text/html");
  const table = doc.querySelector("table");
  if (!table) return null;
  const rows: GridCell[][] = [];
  for (const tr of Array.from(table.querySelectorAll("tr"))) {
    const cells: GridCell[] = [];
    for (const td of Array.from(tr.children)) {
      if (td.tagName !== "TD" && td.tagName !== "TH") continue;
      for (const br of Array.from(td.querySelectorAll("br"))) br.replaceWith("\n");
      const cell: GridCell = { text: (td.textContent ?? "").replace(/ /g, " ").trim() };
      const colspan = Number(td.getAttribute("colspan") ?? 1);
      const rowspan = Number(td.getAttribute("rowspan") ?? 1);
      if (colspan > 1) cell.colspan = colspan;
      if (rowspan > 1) cell.rowspan = rowspan;
      if (td.tagName === "TH") cell.header = true;
      cells.push(cell);
    }
    if (cells.length) rows.push(cells);
  }
  return rows.length ? rows : null;
}

/** Expand spans into a dense rectangular text grid (spanned slots are ""). */
export function densify(rows: GridCell[][]): string[][] {
  const out: string[][] = [];
  rows.forEach((cells, r) => {
    out[r] ??= [];
    let c = 0;
    for (const cell of cells) {
      while (out[r]![c] !== undefined) c++;
      for (let dr = 0; dr < (cell.rowspan ?? 1); dr++) {
        out[r + dr] ??= [];
        for (let dc = 0; dc < (cell.colspan ?? 1); dc++) out[r + dr]![c + dc] = dr === 0 && dc === 0 ? cell.text : "";
      }
      c += cell.colspan ?? 1;
    }
  });
  const width = Math.max(0, ...out.map((r) => r.length));
  return out.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}
