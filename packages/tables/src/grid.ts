import { coerceNumber } from "./formula";

export type SortDirection = "asc" | "desc";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * Spreadsheet-style comparison: numbers before text, numbers numerically,
 * text with natural ordering ("item 2" < "item 10"), blanks always last.
 */
export function compareCells(a: string, b: string, direction: SortDirection = "asc"): number {
  const ea = a.trim() === "";
  const eb = b.trim() === "";
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  const na = coerceNumber(a);
  const nb = coerceNumber(b);
  let result: number;
  if (na !== null && nb !== null) result = na - nb;
  else if (na !== null) result = -1;
  else if (nb !== null) result = 1;
  else result = collator.compare(a, b);
  return direction === "asc" ? result : -result;
}

/** Stable sort of row indices by a column. */
export function sortOrder(rows: readonly (readonly string[])[], column: number, direction: SortDirection): number[] {
  return rows
    .map((r, i) => ({ i, v: r[column] ?? "" }))
    .sort((x, y) => compareCells(x.v, y.v, direction) || x.i - y.i)
    .map((x) => x.i);
}

export type FilterOperator = "contains" | "equals" | "notEquals" | "gt" | "lt" | "empty" | "notEmpty";

export interface ColumnFilter {
  column: number;
  operator?: FilterOperator;
  value?: string;
}

export function matchesFilter(cell: string, filter: ColumnFilter): boolean {
  const v = cell.trim();
  const q = (filter.value ?? "").trim();
  switch (filter.operator ?? "contains") {
    case "contains":
      return v.toLowerCase().includes(q.toLowerCase());
    case "equals":
      return collator.compare(v, q) === 0;
    case "notEquals":
      return collator.compare(v, q) !== 0;
    case "gt":
      return v !== "" && compareCells(v, q) > 0;
    case "lt":
      return v !== "" && compareCells(v, q) < 0;
    case "empty":
      return v === "";
    case "notEmpty":
      return v !== "";
  }
}

export function filterRows(rows: readonly (readonly string[])[], filters: readonly ColumnFilter[]): boolean[] {
  return rows.map((r) => filters.every((f) => matchesFilter(r[f.column] ?? "", f)));
}
