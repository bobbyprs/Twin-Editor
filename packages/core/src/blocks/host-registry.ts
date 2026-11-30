import type { LexicalEditor } from "lexical";
import type { BlockData } from "../types";

/** What BlockNode needs from its editor's host (serialization only). */
export interface BlockSerializationHost {
  toHTML(blockType: string, data: BlockData): string;
  toPlainText(blockType: string, data: BlockData): string;
}

const hosts = new WeakMap<LexicalEditor, BlockSerializationHost>();

export function setBlockHost(editor: LexicalEditor, host: BlockSerializationHost | null): void {
  if (host) hosts.set(editor, host);
  else hosts.delete(editor);
}

export function getBlockHost(editor: LexicalEditor | null): BlockSerializationHost | undefined {
  return editor ? hosts.get(editor) : undefined;
}
