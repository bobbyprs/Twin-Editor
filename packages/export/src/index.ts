import { definePlugin, type EditorInstance, type EditorPlugin, escapeHtml } from "@nemotron/core";
import { DOCX_MIME, type DocxOptions, documentToDocx } from "./docx";

export { DOCX_MIME, type DocxOptions, documentToDocx } from "./docx";

export interface HtmlDocumentOptions {
  title?: string;
  lang?: string;
  /** CSS inlined into <style>. Pass the contents of @nemotron/core/styles.css for a faithful copy. */
  css?: string;
}

/** A complete, standalone, sanitized HTML file (no scripts). */
export function toHtmlDocument(editor: EditorInstance, options: HtmlDocumentOptions = {}): string {
  const title = escapeHtml(options.title ?? "Document");
  const body = editor.export("html");
  return `<!doctype html>
<html lang="${escapeHtml(options.lang ?? "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; frame-src https:; media-src https:">
<title>${title}</title>
<style>
body { max-width: 46rem; margin: 2rem auto; padding: 0 1rem; font: 16px/1.6 system-ui, sans-serif; color: #1f2328; }
img, video, iframe { max-width: 100%; }
table { border-collapse: collapse; } td, th { border: 1px solid #d0d7de; padding: 4px 8px; }
pre, code { font-family: ui-monospace, monospace; background: #f6f8fa; }
aside[data-callout] { border-left: 4px solid #0969da; background: #f6f8fa; padding: 8px 12px; margin: 0 0 12px; }
${options.css ?? ""}
</style>
</head>
<body class="ed-root">
${body}
</body>
</html>`;
}

export function toDocx(editor: EditorInstance, options: DocxOptions = {}): Blob {
  const blockText =
    options.blockText ??
    ((type: string, data: Record<string, unknown>) => {
      const def = editor.registry.blocks().find((b) => b.name === type);
      return def?.serializer?.toPlainText?.(data as never) ?? "";
    });
  const bytes = documentToDocx(editor.getDocument(), { ...options, blockText });
  return new Blob([bytes as BlobPart], { type: DOCX_MIME });
}

/**
 * PDF via the browser's own print engine (vector text, selectable, no
 * server, no heavy JS PDF library). Opens the print dialog; users choose
 * "Save as PDF".
 */
export function printToPdf(editor: EditorInstance, options: HtmlDocumentOptions = {}): void {
  const html = toHtmlDocument(editor, {
    ...options,
    css: `${options.css ?? ""}\n@page { margin: 2cm; } @media print { body { margin: 0; max-width: none; } }`,
  });
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0";
  frame.srcdoc = html;
  frame.addEventListener("load", () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  });
  document.body.append(frame);
}

/** Trigger a file download in the browser. */
export function download(content: Blob | string, filename: string, mime = "text/plain"): void {
  const blob = typeof content === "string" ? new Blob([content], { type: `${mime};charset=utf-8` }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export type ExportFormat = "html" | "html-document" | "markdown" | "json" | "text" | "docx" | "pdf";

const EXT: Record<Exclude<ExportFormat, "pdf">, [string, string]> = {
  html: ["html", "text/html"],
  "html-document": ["html", "text/html"],
  markdown: ["md", "text/markdown"],
  json: ["json", "application/json"],
  text: ["txt", "text/plain"],
  docx: ["docx", DOCX_MIME],
};

/** One call to export & download in any supported format. */
export function exportAs(editor: EditorInstance, format: ExportFormat, basename = "document"): void {
  if (format === "pdf") return printToPdf(editor, { title: basename });
  const [ext, mime] = EXT[format];
  const content =
    format === "docx"
      ? toDocx(editor, { title: basename })
      : format === "html-document"
        ? toHtmlDocument(editor, { title: basename })
        : editor.export(format);
  download(content, `${basename}.${ext}`, mime);
}

/** Registers "html-document" as a format and export.* commands. */
export function exportPlugin(): EditorPlugin {
  return definePlugin({
    name: "@nemotron/export",
    setup(ctx) {
      ctx.registerFormat({ format: "html-document", mimeType: "text/html", export: (e) => toHtmlDocument(e) });
      for (const f of ["html", "markdown", "json", "text", "docx", "pdf", "html-document"] as ExportFormat[]) {
        ctx.registerCommand<string | undefined>({
          id: `export.${f}`,
          label: `Export as ${f.toUpperCase()}`,
          run: (e, name) => exportAs(e, f, name ?? "document"),
        });
      }
      ctx.registerMenu({
        id: "export",
        location: "toolbar-overflow",
        items: [
          { id: "pdf", label: "PDF", command: "export.pdf" },
          { id: "docx", label: "Word (.docx)", command: "export.docx" },
          { id: "markdown", label: "Markdown", command: "export.markdown" },
          { id: "html", label: "HTML", command: "export.html-document" },
          { id: "json", label: "JSON", command: "export.json" },
        ],
      });
    },
  });
}
