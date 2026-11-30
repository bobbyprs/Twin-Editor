import { $createHorizontalRuleNode, $isHorizontalRuleNode, HorizontalRuleNode } from "@lexical/extension";
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  CHECK_LIST,
  ELEMENT_TRANSFORMERS,
  type ElementTransformer,
  isTableRowDivider,
  MULTILINE_ELEMENT_TRANSFORMERS,
  type MultilineElementTransformer,
  TEXT_FORMAT_TRANSFORMERS,
  TEXT_MATCH_TRANSFORMERS,
  type Transformer,
} from "@lexical/markdown";
import {
  $createTableCellNode,
  $createTableNode,
  $createTableRowNode,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  TableCellHeaderStates,
  TableCellNode,
  TableNode,
  TableRowNode,
} from "@lexical/table";
import {
  $createBlockNode,
  $createCalloutNode,
  $isBlockNode,
  $isCalloutNode,
  BlockNode,
  CalloutNode,
  type CalloutVariant,
  type EditorInstance,
} from "@nemotron/core";
import type { ElementNode, LexicalNode } from "lexical";

/* ------------------------------------------------------------------ */
/* Horizontal rule                                                     */
/* ------------------------------------------------------------------ */

export const HR: ElementTransformer = {
  dependencies: [HorizontalRuleNode],
  export: (node) => ($isHorizontalRuleNode(node) ? "---" : null),
  regExp: /^(---|\*\*\*|___)\s?$/,
  replace: (parent, _children, _match, isImport) => {
    const hr = $createHorizontalRuleNode();
    if (isImport || parent.getNextSibling() != null) parent.replace(hr);
    else parent.insertBefore(hr);
    hr.selectNext();
  },
  type: "element",
};

/* ------------------------------------------------------------------ */
/* Callouts ⇄ GitHub alerts:  > [!WARNING]                              */
/* ------------------------------------------------------------------ */

const IMPORT_VARIANT: Record<string, CalloutVariant> = {
  NOTE: "note",
  TIP: "tip",
  IMPORTANT: "info",
  INFO: "info",
  SUCCESS: "success",
  WARNING: "warning",
  CAUTION: "alert",
  DANGER: "alert",
  ALERT: "alert",
};
const EXPORT_VARIANT: Record<CalloutVariant, string> = {
  note: "NOTE",
  tip: "TIP",
  info: "IMPORTANT",
  success: "SUCCESS",
  warning: "WARNING",
  alert: "CAUTION",
};

export function createCalloutTransformer(all: () => Transformer[]): MultilineElementTransformer {
  return {
    dependencies: [CalloutNode],
    regExpStart: /^>\s*\[!(\w+)\]\s*$/,
    handleImportAfterStartMatch: ({ lines, rootNode, startLineIndex, startMatch }) => {
      const variant = IMPORT_VARIANT[(startMatch[1] ?? "").toUpperCase()];
      if (!variant) return null;
      const body: string[] = [];
      let i = startLineIndex + 1;
      while (i < lines.length && /^>/.test(lines[i]!)) {
        body.push(lines[i]!.replace(/^>\s?/, ""));
        i++;
      }
      const callout = $createCalloutNode(variant);
      $convertFromMarkdownString(body.join("\n"), all(), callout);
      rootNode.append(callout);
      return [true, i - 1];
    },
    export: (node) => {
      if (!$isCalloutNode(node)) return null;
      const inner = $convertToMarkdownString(all(), node);
      const quoted = inner
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
      return `> [!${EXPORT_VARIANT[node.getVariant()]}]\n${quoted}`;
    },
    replace: () => false,
    type: "multiline-element",
  };
}

/* ------------------------------------------------------------------ */
/* SDK blocks ⇄ fenced code:  ```block:<name>  or a custom fence        */
/* ------------------------------------------------------------------ */

export function createBlockTransformer(editor: EditorInstance): MultilineElementTransformer {
  const fences = () => {
    const map = new Map<string, string>();
    for (const def of editor.registry.blocks()) if (def.serializer?.fence) map.set(def.serializer.fence, def.name);
    return map;
  };
  return {
    dependencies: [BlockNode],
    regExpStart: /^```([\w@/.:-]+)\s*$/,
    handleImportAfterStartMatch: ({ lines, rootNode, startLineIndex, startMatch }) => {
      const tag = startMatch[1] ?? "";
      const name = tag.startsWith("block:") ? tag.slice(6) : fences().get(tag);
      if (!name) return null; // not ours: let the CODE transformer handle it
      let end = startLineIndex + 1;
      while (end < lines.length && !/^```\s*$/.test(lines[end]!)) end++;
      const body = lines.slice(startLineIndex + 1, end).join("\n");
      const def = editor.registry.blocks().find((b) => b.name === name);
      let data: Record<string, unknown>;
      try {
        data = def?.serializer?.fromMarkdown
          ? def.serializer.fromMarkdown(body)
          : (JSON.parse(body || "{}") as Record<string, unknown>);
      } catch {
        data = { source: body };
      }
      if (def?.validate && !def.validate(data)) data = { ...def.defaultData(), ...(data as Record<string, unknown>) };
      rootNode.append($createBlockNode(name, data));
      return [true, Math.min(end, lines.length - 1)];
    },
    export: (node) => {
      if (!$isBlockNode(node)) return null;
      const name = node.getBlockType();
      const data = node.getData();
      const def = editor.registry.blocks().find((b) => b.name === name);
      const custom = def?.serializer?.toMarkdown?.(data);
      if (custom != null) return custom;
      return `\`\`\`block:${name}\n${JSON.stringify(data, null, 2)}\n\`\`\``;
    },
    replace: () => false,
    type: "multiline-element",
  };
}

/* ------------------------------------------------------------------ */
/* GFM tables                                                          */
/* ------------------------------------------------------------------ */

const TABLE_ROW = /^\|(.*)\|\s*$/;

function splitRow(line: string): string[] {
  const inner = TABLE_ROW.exec(line)?.[1] ?? "";
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (ch === "\\" && inner[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (ch === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

export function createTableTransformer(all: () => Transformer[]): MultilineElementTransformer {
  return {
    dependencies: [TableNode, TableRowNode, TableCellNode],
    regExpStart: TABLE_ROW,
    handleImportAfterStartMatch: ({ lines, rootNode, startLineIndex }) => {
      // Require a divider on the 2nd line, as GFM does.
      if (!lines[startLineIndex + 1] || !isTableRowDivider(lines[startLineIndex + 1]!)) return null;
      const rows: string[][] = [splitRow(lines[startLineIndex]!)];
      let i = startLineIndex + 2;
      while (i < lines.length && TABLE_ROW.test(lines[i]!)) rows.push(splitRow(lines[i++]!));
      const width = Math.max(...rows.map((r) => r.length));
      const table = $createTableNode();
      rows.forEach((cells, r) => {
        const row = $createTableRowNode();
        for (let c = 0; c < width; c++) {
          const cell = $createTableCellNode(r === 0 ? TableCellHeaderStates.ROW : TableCellHeaderStates.NO_STATUS);
          $convertFromMarkdownString((cells[c] ?? "").replace(/<br\s*\/?>/gi, "\n"), all(), cell);
          row.append(cell);
        }
        table.append(row);
      });
      rootNode.append(table);
      return [true, i - 1];
    },
    export: (node) => {
      if (!$isTableNode(node)) return null;
      const rows = node.getChildren().filter($isTableRowNode);
      const out: string[] = [];
      rows.forEach((row, r) => {
        const cells = row
          .getChildren()
          .filter($isTableCellNode)
          .map((cell) =>
            $convertToMarkdownString(all(), cell as ElementNode)
              .replace(/\n+/g, "<br>")
              .replace(/\|/g, "\\|"),
          );
        out.push(`| ${cells.join(" | ")} |`);
        if (r === 0) out.push(`| ${cells.map(() => "---").join(" | ")} |`);
      });
      return out.join("\n");
    },
    replace: () => false,
    type: "multiline-element",
  };
}

/* ------------------------------------------------------------------ */
/* Images:  ![alt](src "caption")  ⇄  image block (when registered)    */
/* ------------------------------------------------------------------ */

export function createImageTransformer(editor: EditorInstance): ElementTransformer {
  return {
    dependencies: [BlockNode],
    export: () => null, // the image block's own serializer.toMarkdown handles export
    regExp: /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/,
    replace: (parent, _children, match) => {
      const def = editor.registry.blocks().find((b) => b.name === "image");
      if (!def) return false;
      const data = { ...def.defaultData(), src: match[2] ?? "", alt: match[1] ?? "", caption: match[3] ?? "" };
      if (def.validate && !def.validate(data)) return false;
      parent.replace($createBlockNode("image", data));
    },
    type: "element",
  };
}

/** The complete, ordered transformer set. Order matters: specific before generic. */
export function createTransformers(editor: EditorInstance, extra: Transformer[] = []): Transformer[] {
  const list: Transformer[] = [];
  const all = () => list;
  list.push(
    ...extra,
    createCalloutTransformer(all),
    createBlockTransformer(editor),
    createTableTransformer(all),
    createImageTransformer(editor),
    HR,
    CHECK_LIST,
    ...ELEMENT_TRANSFORMERS,
    ...MULTILINE_ELEMENT_TRANSFORMERS,
    ...TEXT_FORMAT_TRANSFORMERS,
    ...TEXT_MATCH_TRANSFORMERS,
  );
  return list;
}

/** Exposed for tests and custom pipelines. */
export function isMarkdownNode(node: LexicalNode): boolean {
  return $isBlockNode(node) || $isCalloutNode(node) || $isTableNode(node) || $isHorizontalRuleNode(node);
}
