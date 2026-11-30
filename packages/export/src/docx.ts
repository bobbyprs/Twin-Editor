import type { EditorDocument } from "@nemotron/core";
import { sanitizeUrl } from "@nemotron/core";
import { strToU8, zipSync } from "fflate";

/**
 * DOCX (Office Open XML) export, generated locally from the document JSON.
 * Supports headings, paragraphs, quotes, bold/italic/underline/strike/
 * code/sub/sup/highlight, colors, hyperlinks, bullet/numbered/check lists
 * (nested), tables (with spans), code blocks, callouts and dividers.
 */

interface SNode {
  type: string;
  children?: SNode[];
  text?: string;
  format?: number | string;
  style?: string;
  tag?: string;
  listType?: string;
  checked?: boolean;
  url?: string;
  colSpan?: number;
  rowSpan?: number;
  headerState?: number;
  variant?: string;
  blockType?: string;
  data?: Record<string, unknown>;
}

const IS_BOLD = 1;
const IS_ITALIC = 2;
const IS_STRIKE = 4;
const IS_UNDERLINE = 8;
const IS_CODE = 16;
const IS_SUB = 32;
const IS_SUP = 64;
const IS_HIGHLIGHT = 128;

const xml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // XML 1.0 forbids most control characters.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

function cssColor(style: string | undefined, prop: string): string | null {
  if (!style) return null;
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i").exec(style);
  if (!m) return null;
  const v = m[1]!.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1]!;
    return (h.length === 3 ? h.replace(/./g, (c) => c + c) : h).toUpperCase();
  }
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(v);
  if (rgb)
    return [rgb[1], rgb[2], rgb[3]]
      .map((n) => Number(n).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  return null;
}

class DocxWriter {
  private body: string[] = [];
  private rels: string[] = [];
  private relSeq = 1;

  constructor(private readonly blockText: (n: SNode) => string) {}

  run(node: SNode, extra: { code?: boolean } = {}): string {
    const f = typeof node.format === "number" ? node.format : 0;
    const props: string[] = [];
    if (f & IS_BOLD) props.push("<w:b/>");
    if (f & IS_ITALIC) props.push("<w:i/>");
    if (f & IS_UNDERLINE) props.push('<w:u w:val="single"/>');
    if (f & IS_STRIKE) props.push("<w:strike/>");
    if (f & IS_SUB) props.push('<w:vertAlign w:val="subscript"/>');
    if (f & IS_SUP) props.push('<w:vertAlign w:val="superscript"/>');
    if (f & IS_HIGHLIGHT) props.push('<w:highlight w:val="yellow"/>');
    if (f & IS_CODE || extra.code) props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
    const color = cssColor(node.style, "color");
    if (color) props.push(`<w:color w:val="${color}"/>`);
    const bg = cssColor(node.style, "background-color");
    if (bg) props.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>`);
    const rPr = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
    return `<w:r>${rPr}<w:t xml:space="preserve">${xml(node.text ?? "")}</w:t></w:r>`;
  }

  inline(nodes: SNode[] = [], extra: { code?: boolean } = {}): string {
    let out = "";
    for (const n of nodes) {
      if (n.type === "text" || n.type === "code-highlight") out += this.run(n, extra);
      else if (n.type === "linebreak") out += "<w:r><w:br/></w:r>";
      else if (n.type === "tab") out += "<w:r><w:tab/></w:r>";
      else if (n.type === "link" || n.type === "autolink") {
        const url = sanitizeUrl(n.url ?? "");
        if (!url) {
          out += this.inline(n.children, extra);
          continue;
        }
        const id = `rIdLink${this.relSeq++}`;
        this.rels.push(
          `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xml(url)}" TargetMode="External"/>`,
        );
        out += `<w:hyperlink r:id="${id}">${this.inline(n.children, extra)
          .replace(/<w:rPr>/g, '<w:rPr><w:rStyle w:val="Hyperlink"/>')
          .replace(/<w:r><w:t/g, '<w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t')}</w:hyperlink>`;
      } else if (n.children) out += this.inline(n.children, extra); // mark, etc.
    }
    return out;
  }

  para(content: string, pPr = ""): string {
    return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${content}</w:p>`;
  }

  block(node: SNode, ctx: { listLevel?: number; numId?: number } = {}): string {
    switch (node.type) {
      case "paragraph":
        return this.para(this.inline(node.children), alignment(node));
      case "heading": {
        const level = Number((node.tag ?? "h1").slice(1)) || 1;
        return this.para(this.inline(node.children), `<w:pStyle w:val="Heading${level}"/>${alignment(node)}`);
      }
      case "quote":
        return this.para(this.inline(node.children), '<w:pStyle w:val="Quote"/>');
      case "code": {
        const lines: SNode[][] = [[]];
        for (const c of node.children ?? []) {
          if (c.type === "linebreak") lines.push([]);
          else lines[lines.length - 1]!.push(c);
        }
        return lines.map((l) => this.para(this.inline(l, { code: true }), '<w:pStyle w:val="Code"/>')).join("");
      }
      case "list": {
        const level = ctx.listLevel ?? 0;
        const numId = node.listType === "number" ? 2 : 1;
        return (node.children ?? []).map((item) => this.block(item, { listLevel: level, numId })).join("");
      }
      case "listitem": {
        const level = ctx.listLevel ?? 0;
        const nested = (node.children ?? []).filter((c) => c.type === "list");
        const inline = (node.children ?? []).filter((c) => c.type !== "list");
        let out = "";
        if (inline.length) {
          const box = node.checked === undefined ? "" : node.checked ? "☑ " : "☐ ";
          const prefix = box ? `<w:r><w:t xml:space="preserve">${box}</w:t></w:r>` : "";
          const numPr = box
            ? ""
            : `<w:numPr><w:ilvl w:val="${Math.min(level, 8)}"/><w:numId w:val="${ctx.numId ?? 1}"/></w:numPr>`;
          out += this.para(
            prefix + this.inline(inline),
            `<w:pStyle w:val="ListParagraph"/>${numPr}${box ? `<w:ind w:left="${360 * (level + 1)}"/>` : ""}`,
          );
        }
        for (const list of nested) out += this.block(list, { listLevel: level + 1 });
        return out;
      }
      case "table":
        return this.table(node);
      case "callout":
        return (node.children ?? [])
          .map((c) =>
            this.block(c).replace(
              /<w:p>(<w:pPr>)?/,
              (_m, hasPPr) =>
                `<w:p><w:pPr><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${calloutColor(node.variant)}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>${hasPPr ? "" : "</w:pPr>"}`,
            ),
          )
          .join("");
      case "horizontalrule":
        return this.para("", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D0D7DE"/></w:pBdr>');
      case "block": {
        const text = this.blockText(node);
        return text ? this.para(`<w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`) : "";
      }
      default:
        return node.children ? node.children.map((c) => this.block(c, ctx)).join("") : "";
    }
  }

  table(node: SNode): string {
    const rows = node.children ?? [];
    const cols = Math.max(1, ...rows.map((r) => (r.children ?? []).reduce((n, c) => n + (c.colSpan ?? 1), 0)));
    const width = Math.floor(9000 / cols);
    const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>`;
    // Track vertical merges: remaining rowspans per column.
    const pending: number[] = Array(cols).fill(0);
    const body = rows
      .map((row) => {
        let col = 0;
        let cells = "";
        const emit = (content: string, tcPr: string) => {
          cells += `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${tcPr}</w:tcPr>${content}</w:tc>`;
        };
        const flushContinuations = () => {
          while (col < cols && pending[col]! > 0) {
            pending[col]!--;
            emit("<w:p/>", "<w:vMerge/>");
            col++;
          }
        };
        for (const cell of row.children ?? []) {
          flushContinuations();
          const span = cell.colSpan ?? 1;
          const rs = cell.rowSpan ?? 1;
          if (rs > 1) for (let i = 0; i < span; i++) pending[col + i] = rs - 1;
          const content = (cell.children ?? []).map((c) => this.block(c)).join("") || "<w:p/>";
          const header = cell.headerState ? '<w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>' : "";
          emit(
            content,
            `${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${rs > 1 ? '<w:vMerge w:val="restart"/>' : ""}${header}`,
          );
          col += span;
        }
        flushContinuations();
        return `<w:tr>${cells}</w:tr>`;
      })
      .join("");
    return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>${grid}${body}</w:tbl><w:p/>`;
  }

  build(root: SNode): { document: string; rels: string } {
    for (const child of root.children ?? []) this.body.push(this.block(child));
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${this.body.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${this.rels.join("")}</Relationships>`;
    return { document, rels };
  }
}

function alignment(node: SNode): string {
  const f = node.format;
  const map: Record<string, string> = { center: "center", right: "right", end: "right", justify: "both" };
  return typeof f === "string" && map[f] ? `<w:jc w:val="${map[f]}"/>` : "";
}

function calloutColor(variant?: string): string {
  return (
    ({ warning: "9A6700", alert: "D1242F", success: "1A7F37", tip: "1A7F37", note: "59636E" } as Record<string, string>)[
      variant ?? ""
    ] ?? "0969DA"
  );
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;

function stylesXml(): string {
  const heading = (n: number, size: number) =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[
    [1, 40],
    [2, 32],
    [3, 28],
    [4, 24],
    [5, 22],
    [6, 22],
  ]
    .map(([n, s]) => heading(n!, s!))
    .join(
      "",
    )}<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D0D7DE"/></w:pBdr></w:pPr><w:rPr><w:i/><w:color w:val="59636E"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/></w:pPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0969DA"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="D0D7DE"/><w:left w:val="single" w:sz="4" w:color="D0D7DE"/><w:bottom w:val="single" w:sz="4" w:color="D0D7DE"/><w:right w:val="single" w:sz="4" w:color="D0D7DE"/><w:insideH w:val="single" w:sz="4" w:color="D0D7DE"/><w:insideV w:val="single" w:sz="4" w:color="D0D7DE"/></w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
}

function numberingXml(): string {
  const bullets = ["•", "◦", "▪", "•", "◦", "▪", "•", "◦", "▪"];
  const formats = [
    "decimal",
    "lowerLetter",
    "lowerRoman",
    "decimal",
    "lowerLetter",
    "lowerRoman",
    "decimal",
    "lowerLetter",
    "lowerRoman",
  ];
  const lvl = (i: number, fmt: string, text: string) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0">${bullets.map((b, i) => lvl(i, "bullet", b)).join("")}</w:abstractNum><w:abstractNum w:abstractNumId="1">${formats.map((f, i) => lvl(i, f, `%${i + 1}.`)).join("")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
}

function coreXml(title: string): string {
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
}

export interface DocxOptions {
  title?: string;
  /** Plain-text fallback for SDK blocks (defaults to JSON-free summary). */
  blockText?: (blockType: string, data: Record<string, unknown>) => string;
}

/** Build a .docx as bytes. Pure: runs in browsers, workers and Node. */
export function documentToDocx(doc: EditorDocument, options: DocxOptions = {}): Uint8Array {
  const writer = new DocxWriter((n) => options.blockText?.(n.blockType ?? "", n.data ?? {}) ?? "");
  const { document, rels } = writer.build(doc.content.root as unknown as SNode);
  return zipSync(
    {
      "[Content_Types].xml": strToU8(CONTENT_TYPES),
      "_rels/.rels": strToU8(ROOT_RELS),
      "docProps/core.xml": strToU8(coreXml(options.title ?? "Document")),
      "word/document.xml": strToU8(document),
      "word/_rels/document.xml.rels": strToU8(rels),
      "word/styles.xml": strToU8(stylesXml()),
      "word/numbering.xml": strToU8(numberingXml()),
    },
    { level: 6 },
  );
}

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
