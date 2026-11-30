import { $insertDataTransferForRichText } from "@lexical/clipboard";
import { $getSelection, COMMAND_PRIORITY_HIGH, type LexicalEditor, PASTE_COMMAND } from "lexical";
import { validateSerializedTree } from "../security/validate";
import type { ContentLimits } from "../types";

const LEXICAL_MIME = "application/x-lexical-editor";

export interface SecurePasteOptions {
  sanitize(html: string): string;
  limits: ContentLimits;
  knownTypes(): ReadonlySet<string>;
  onReject(reason: string): void;
}

/**
 * Defense-in-depth paste pipeline, ahead of Lexical's own handler:
 *
 *  1. Size gate: reject payloads beyond `limits.maxCharacters`.
 *  2. text/html is sanitized (DOMPurify + URL/CSS policy) BEFORE parsing.
 *  3. Lexical JSON from other editors is structurally validated; invalid
 *     payloads are dropped and the paste falls back to HTML/plain text.
 *  4. Files are passed through untouched for media plugins to handle.
 */
export function registerSecurePaste(editor: LexicalEditor, options: SecurePasteOptions): () => void {
  return editor.registerCommand(
    PASTE_COMMAND,
    (event) => {
      if (!(event instanceof ClipboardEvent) || !event.clipboardData) return false;
      const source = event.clipboardData;
      if (source.files.length > 0 && !source.types.includes("text/html")) return false;

      const html = source.getData("text/html");
      const text = source.getData("text/plain");
      let lexicalJson = source.getData(LEXICAL_MIME);

      const size = Math.max(html.length, text.length, lexicalJson.length);
      if (size > options.limits.maxCharacters * 2) {
        event.preventDefault();
        options.onReject(`Pasted content is too large (${size} characters).`);
        return true;
      }

      if (lexicalJson) {
        try {
          const parsed = JSON.parse(lexicalJson) as { nodes?: unknown[] };
          const root = { type: "root", children: parsed.nodes ?? [] };
          const result = validateSerializedTree(root, new Set([...options.knownTypes(), "root"]), options.limits);
          if (!result.ok) lexicalJson = "";
        } catch {
          lexicalJson = "";
        }
      }

      const cleanHtml = html ? options.sanitize(html) : "";
      const types = [lexicalJson && LEXICAL_MIME, cleanHtml && "text/html", text && "text/plain"].filter(Boolean) as string[];
      const proxy = {
        types,
        files: source.files,
        items: source.items,
        getData(type: string): string {
          if (type === LEXICAL_MIME) return lexicalJson;
          if (type === "text/html") return cleanHtml;
          if (type === "text/plain") return text;
          return "";
        },
      } as unknown as DataTransfer;

      event.preventDefault();
      editor.update(() => {
        const selection = $getSelection();
        if (selection) $insertDataTransferForRichText(proxy, selection, editor);
      });
      return true;
    },
    COMMAND_PRIORITY_HIGH,
  );
}
