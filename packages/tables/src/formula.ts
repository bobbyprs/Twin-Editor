/**
 * Spreadsheet formula engine.
 *
 * - Pure TypeScript: no eval / new Function, so it is CSP-safe and cannot
 *   execute injected code.
 * - Excel-compatible syntax: =SUM(A1:B3)*2, =IF(A1>10,"big","small"), $A$1.
 * - Whole-sheet evaluation with memoization and cycle detection (#CYCLE!).
 */

export type ErrorCode = "#REF!" | "#DIV/0!" | "#NAME?" | "#VALUE!" | "#CYCLE!" | "#ERROR!" | "#N/A";

export class FormulaError {
  constructor(readonly code: ErrorCode) {}
  toString(): string {
    return this.code;
  }
}

export type CellValue = number | string | boolean | FormulaError | null;

/* ------------------------------------------------------------------ */
/* References                                                          */
/* ------------------------------------------------------------------ */

export function columnToIndex(col: string): number {
  let n = 0;
  for (const ch of col.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function indexToColumn(index: number): string {
  let s = "";
  let n = index + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function parseRef(ref: string): { row: number; col: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(ref);
  if (!m) return null;
  return { col: columnToIndex(m[1]!), row: Number(m[2]) - 1 };
}

/* ------------------------------------------------------------------ */
/* Tokenizer                                                           */
/* ------------------------------------------------------------------ */

type Token =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "ref"; v: string }
  | { t: "ident"; v: string }
  | { t: "op"; v: string }
  | { t: "(" | ")" | "," | ":" };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?%?/i.exec(src.slice(i))!;
      let v = Number(m[0].replace("%", ""));
      if (m[0].endsWith("%")) v /= 100;
      out.push({ t: "num", v });
      i += m[0].length;
      continue;
    }
    if (ch === '"') {
      let s = "";
      i++;
      while (i < src.length) {
        if (src[i] === '"' && src[i + 1] === '"') {
          s += '"';
          i += 2;
        } else if (src[i] === '"') break;
        else s += src[i++];
      }
      if (src[i] !== '"') throw new FormulaError("#ERROR!");
      i++;
      out.push({ t: "str", v: s });
      continue;
    }
    const word = /^\$?[A-Za-z_][A-Za-z0-9_.]*\$?\d*/.exec(src.slice(i));
    if (word) {
      const w = word[0];
      out.push(parseRef(w) ? { t: "ref", v: w } : { t: "ident", v: w.toUpperCase() });
      i += w.length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/^&=<>".includes(ch)) out.push({ t: "op", v: ch });
    else if (ch === "(" || ch === ")" || ch === "," || ch === ":") out.push({ t: ch });
    else if (ch === ";")
      out.push({ t: "," }); // European locales
    else throw new FormulaError("#ERROR!");
    i++;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Parser (precedence climbing)                                        */
/* ------------------------------------------------------------------ */

type Node =
  | { k: "lit"; v: CellValue }
  | { k: "ref"; row: number; col: number }
  | { k: "range"; r1: number; c1: number; r2: number; c2: number }
  | { k: "un"; op: string; e: Node }
  | { k: "bin"; op: string; l: Node; r: Node }
  | { k: "call"; name: string; args: Node[] };

const PRECEDENCE: Record<string, number> = {
  "=": 1,
  "<>": 1,
  "<": 1,
  ">": 1,
  "<=": 1,
  ">=": 1,
  "&": 2,
  "+": 3,
  "-": 3,
  "*": 4,
  "/": 4,
  "^": 5,
};

export function parseFormula(src: string): Node {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  const primary = (): Node => {
    const tok = next();
    if (!tok) throw new FormulaError("#ERROR!");
    switch (tok.t) {
      case "num":
        return { k: "lit", v: tok.v };
      case "str":
        return { k: "lit", v: tok.v };
      case "ref": {
        const a = parseRef(tok.v)!;
        if (peek()?.t === ":") {
          next();
          const end = next();
          if (end?.t !== "ref") throw new FormulaError("#REF!");
          const b = parseRef(end.v)!;
          return {
            k: "range",
            r1: Math.min(a.row, b.row),
            c1: Math.min(a.col, b.col),
            r2: Math.max(a.row, b.row),
            c2: Math.max(a.col, b.col),
          };
        }
        return { k: "ref", row: a.row, col: a.col };
      }
      case "ident": {
        if (tok.v === "TRUE" || tok.v === "FALSE") return { k: "lit", v: tok.v === "TRUE" };
        if (peek()?.t !== "(") throw new FormulaError("#NAME?");
        next();
        const args: Node[] = [];
        if (peek()?.t !== ")") {
          do args.push(expr(0));
          while (peek()?.t === "," && next());
        }
        if (next()?.t !== ")") throw new FormulaError("#ERROR!");
        return { k: "call", name: tok.v, args };
      }
      case "op":
        // Excel semantics: unary minus binds tighter than ^, so -2^2 = 4.
        if (tok.v === "-" || tok.v === "+") return { k: "un", op: tok.v, e: expr(6) };
        throw new FormulaError("#ERROR!");
      case "(": {
        const e = expr(0);
        if (next()?.t !== ")") throw new FormulaError("#ERROR!");
        return e;
      }
      default:
        throw new FormulaError("#ERROR!");
    }
  };

  const expr = (minPrec: number): Node => {
    let left = primary();
    while (true) {
      const tok = peek();
      if (tok?.t !== "op") break;
      const prec = PRECEDENCE[tok.v]!;
      if (prec < minPrec) break;
      next();
      // ^ is right-associative; everything else left.
      const right = expr(tok.v === "^" ? prec : prec + 0.01);
      left = { k: "bin", op: tok.v, l: left, r: right };
    }
    return left;
  };

  const ast = expr(0);
  if (pos !== tokens.length) throw new FormulaError("#ERROR!");
  return ast;
}

/* ------------------------------------------------------------------ */
/* Evaluation                                                          */
/* ------------------------------------------------------------------ */

export interface EvalContext {
  cell(row: number, col: number): CellValue;
  rows: number;
  cols: number;
}

const isErr = (v: unknown): v is FormulaError => v instanceof FormulaError;

function toNumber(v: CellValue): number | FormulaError {
  if (isErr(v)) return v;
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = coerceNumber(v);
  return n === null ? new FormulaError("#VALUE!") : n;
}

const toText = (v: CellValue): string => (v === null ? "" : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v));
const truthy = (v: CellValue): boolean | FormulaError => {
  if (isErr(v)) return v;
  if (typeof v === "string") return v.length > 0 && v.toUpperCase() !== "FALSE";
  return Boolean(v);
};

/** "1,234.5" → 1234.5, "12%" → 0.12, "$5" → 5. Returns null for non-numbers. */
export function coerceNumber(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = /^([-+]?)[$€£¥]?\s*(\d{1,3}(,\d{3})+|\d*)(\.\d+)?(%?)$/.exec(t);
  if (!m || (!m[2] && !m[4])) return null;
  let n = Number(`${m[1]}${(m[2] ?? "").replace(/,/g, "")}${m[4] ?? ""}`);
  if (m[5]) n /= 100;
  return Number.isFinite(n) ? n : null;
}

type Fn = (args: Array<CellValue | CellValue[]>) => CellValue;

const flat = (args: Array<CellValue | CellValue[]>): CellValue[] => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
const numbers = (args: Array<CellValue | CellValue[]>): number[] | FormulaError => {
  const out: number[] = [];
  for (const a of args) {
    if (Array.isArray(a)) {
      // Ranges: ignore text/empty like Excel.
      for (const v of a) {
        if (isErr(v)) return v;
        if (typeof v === "number") out.push(v);
      }
    } else {
      const n = toNumber(a);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return out;
};
const numFn =
  (f: (ns: number[]) => CellValue): Fn =>
  (args) => {
    const ns = numbers(args);
    return isErr(ns) ? ns : f(ns);
  };

export const FUNCTIONS: Record<string, Fn> = {
  SUM: numFn((ns) => ns.reduce((a, b) => a + b, 0)),
  PRODUCT: numFn((ns) => ns.reduce((a, b) => a * b, 1)),
  AVERAGE: numFn((ns) => (ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : new FormulaError("#DIV/0!"))),
  AVG: (a) => FUNCTIONS.AVERAGE!(a),
  MIN: numFn((ns) => (ns.length ? Math.min(...ns) : 0)),
  MAX: numFn((ns) => (ns.length ? Math.max(...ns) : 0)),
  MEDIAN: numFn((ns) => {
    if (!ns.length) return new FormulaError("#N/A");
    const s = [...ns].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  }),
  COUNT: (args) => flat(args).filter((v) => typeof v === "number").length,
  COUNTA: (args) => flat(args).filter((v) => v !== null && v !== "").length,
  ABS: numFn(([n = 0]) => Math.abs(n)),
  ROUND: numFn(([n = 0, d = 0]) => {
    const f = 10 ** d;
    return Math.round(n * f) / f;
  }),
  IF: (args) => {
    const c = truthy((args[0] as CellValue) ?? false);
    if (isErr(c)) return c;
    return ((c ? args[1] : args[2]) as CellValue) ?? (c ? true : false);
  },
  AND: (args) => {
    for (const v of flat(args)) {
      const t = truthy(v);
      if (isErr(t)) return t;
      if (!t) return false;
    }
    return true;
  },
  OR: (args) => flat(args).some((v) => truthy(v) === true),
  NOT: (args) => {
    const t = truthy((args[0] as CellValue) ?? false);
    return isErr(t) ? t : !t;
  },
  CONCAT: (args) => flat(args).map(toText).join(""),
  CONCATENATE: (args) => flat(args).map(toText).join(""),
  LEN: (args) => toText((args[0] as CellValue) ?? "").length,
  UPPER: (args) => toText((args[0] as CellValue) ?? "").toUpperCase(),
  LOWER: (args) => toText((args[0] as CellValue) ?? "").toLowerCase(),
};

export function evaluate(node: Node, ctx: EvalContext): CellValue {
  switch (node.k) {
    case "lit":
      return node.v;
    case "ref":
      if (node.row >= ctx.rows || node.col >= ctx.cols) return new FormulaError("#REF!");
      return ctx.cell(node.row, node.col);
    case "range":
      return new FormulaError("#VALUE!"); // ranges only valid as function args
    case "un": {
      const n = toNumber(evaluate(node.e, ctx));
      return isErr(n) ? n : node.op === "-" ? -n : n;
    }
    case "bin": {
      const l = evaluate(node.l, ctx);
      const r = evaluate(node.r, ctx);
      if (isErr(l)) return l;
      if (isErr(r)) return r;
      if (node.op === "&") return toText(l) + toText(r);
      if (["=", "<>", "<", ">", "<=", ">="].includes(node.op)) {
        const bothNum = typeof l === "number" && typeof r === "number";
        const a = bothNum ? l : toText(l).toLowerCase();
        const b = bothNum ? r : toText(r).toLowerCase();
        switch (node.op) {
          case "=":
            return a === b;
          case "<>":
            return a !== b;
          case "<":
            return a < b;
          case ">":
            return a > b;
          case "<=":
            return a <= b;
          default:
            return a >= b;
        }
      }
      const a = toNumber(l);
      const b = toNumber(r);
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      switch (node.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          return b === 0 ? new FormulaError("#DIV/0!") : a / b;
        case "^":
          return a ** b;
      }
      return new FormulaError("#ERROR!");
    }
    case "call": {
      const fn = FUNCTIONS[node.name];
      if (!fn) return new FormulaError("#NAME?");
      const args = node.args.map((a): CellValue | CellValue[] => {
        if (a.k !== "range") return evaluate(a, ctx);
        if (a.r2 >= ctx.rows || a.c2 >= ctx.cols) return [new FormulaError("#REF!")];
        const vals: CellValue[] = [];
        for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) vals.push(ctx.cell(r, c));
        return vals;
      });
      return fn(args);
    }
  }
}

/** Interpret a raw cell (as typed) into a value. */
export function literalValue(raw: string): CellValue {
  const t = raw.trim();
  if (t === "") return null;
  const n = coerceNumber(t);
  if (n !== null) return n;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === "true";
  return raw;
}

/** Evaluate a grid of raw cell strings. Formulas start with "=". */
export function evaluateSheet(grid: readonly (readonly string[])[]): CellValue[][] {
  const rows = grid.length;
  const cols = Math.max(0, ...grid.map((r) => r.length));
  const memo = new Map<number, CellValue>();
  const visiting = new Set<number>();
  const asts = new Map<number, Node | FormulaError>();

  const cell = (row: number, col: number): CellValue => {
    const id = row * cols + col;
    if (memo.has(id)) return memo.get(id)!;
    const raw = grid[row]?.[col] ?? "";
    if (!raw.startsWith("=")) {
      const v = literalValue(raw);
      memo.set(id, v);
      return v;
    }
    if (visiting.has(id)) return new FormulaError("#CYCLE!");
    visiting.add(id);
    let ast = asts.get(id);
    if (!ast) {
      try {
        ast = parseFormula(raw.slice(1));
      } catch (e) {
        ast = e instanceof FormulaError ? e : new FormulaError("#ERROR!");
      }
      asts.set(id, ast);
    }
    const v = ast instanceof FormulaError ? ast : evaluate(ast, ctx);
    visiting.delete(id);
    memo.set(id, v);
    return v;
  };
  const ctx: EvalContext = { cell, rows, cols };
  return grid.map((_r, ri) => Array.from({ length: cols }, (_, ci) => (ri < rows ? cell(ri, ci) : null)));
}

export function formatValue(v: CellValue): string {
  if (v === null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v);
}
