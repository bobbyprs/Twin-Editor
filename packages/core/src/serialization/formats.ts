import { $generateHtmlFromNodes, $generateNodesFromDOM } from "@lexical/html";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isDecoratorNode,
  $isElementNode,
  type LexicalEditor,
  type LexicalNode,
  type ParagraphNode,
} from "lexical";
import type { FormatProvider } from "../types";

/** Append nodes to root, wrapping stray inline nodes in paragraphs. */
export function $appendBlocks(nodes: LexicalNode[]): void {
  const root = $getRoot();
  let paragraph: ParagraphNode | null = null;
  for (const node of nodes) {
    const isBlock = ($isElementNode(node) || $isDecoratorNode(node)) && !node.isInline();
    if (isBlock) {
      paragraph = null;
      root.append(node);
    } else {
      if (!paragraph) {
        paragraph = $createParagraphNode();
        root.append(paragraph);
      }
      paragraph.append(node);
    }
  }
}

export function $ensureNotEmpty(): void {
  const root = $getRoot();
  if (root.getChildrenSize() === 0) root.append($createParagraphNode());
}

export function $exportHtml(editor: LexicalEditor, sanitize: (html: string) => string): string {
  return sanitize($generateHtmlFromNodes(editor, null));
}

export function $importHtml(editor: LexicalEditor, html: string, sanitize: (html: string) => string): void {
  const clean = sanitize(html);
  const dom = new DOMParser().parseFromString(clean, "text/html");
  const nodes = $generateNodesFromDOM(editor, dom);
  $getRoot().clear();
  $appendBlocks(nodes);
  $ensureNotEmpty();
}

/** One paragraph per line. Linear time; safe for multi-megabyte input. */
export function $importPlainText(text: string): void {
  const root = $getRoot();
  root.clear();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (const line of lines) {
    const p = $createParagraphNode();
    if (line) p.append($createTextNode(line));
    root.append(p);
  }
  $ensureNotEmpty();
}

export function $exportPlainText(): string {
  return $getRoot()
    .getChildren()
    .map((c) => c.getTextContent())
    .join("\n");
}

export function createCoreFormats(sanitize: (html: string) => string): FormatProvider[] {
  return [
    {
      format: "json",
      mimeType: "application/json",
      export: (editor) => JSON.stringify(editor.getDocument()),
      import: (editor, content) => editor.setDocument(JSON.parse(content)),
    },
    {
      format: "html",
      mimeType: "text/html",
      export: (editor) => editor.lexical.read(() => $exportHtml(editor.lexical, sanitize)),
      import: (editor, content) =>
        editor.lexical.update(() => $importHtml(editor.lexical, content, sanitize), { discrete: true }),
    },
    {
      format: "text",
      mimeType: "text/plain",
      export: (editor) => editor.lexical.read($exportPlainText),
      import: (editor, content) => editor.lexical.update(() => $importPlainText(content), { discrete: true }),
    },
  ];
}
