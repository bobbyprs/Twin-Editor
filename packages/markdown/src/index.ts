import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  registerMarkdownShortcuts,
  type Transformer,
} from "@lexical/markdown";
import { $ensureNotEmpty, createEditor, definePlugin, type EditorOptions, type EditorPlugin } from "@nemotron/core";
import { createTransformers } from "./transformers";

export type { Transformer } from "@lexical/markdown";
export * from "./transformers";

export interface MarkdownPluginOptions {
  /** Live markdown shortcuts while typing ("# ", "- ", "**bold**", ...). Default true. */
  shortcuts?: boolean;
  /** Extra transformers, tried before the built-ins. */
  transformers?: Transformer[];
}

/**
 * First-class Markdown:
 *   - `editor.export("markdown")` / `editor.import(md, "markdown")`
 *   - live shortcuts while typing
 *   - GFM tables, task lists, GitHub alerts (callouts), fenced SDK blocks
 */
export function markdownPlugin(options: MarkdownPluginOptions = {}): EditorPlugin {
  return definePlugin({
    name: "@nemotron/markdown",
    setup(ctx) {
      const transformers = () => createTransformers(ctx.editor, options.transformers);
      ctx.registerFormat({
        format: "markdown",
        mimeType: "text/markdown",
        export: (editor) => editor.lexical.read(() => $convertToMarkdownString(transformers())),
        import: (editor, markdown) =>
          editor.lexical.update(
            () => {
              $convertFromMarkdownString(markdown.replace(/\r\n?/g, "\n"), transformers());
              $ensureNotEmpty();
            },
            { discrete: true },
          ),
      });
      if (options.shortcuts !== false) {
        ctx.onDispose(registerMarkdownShortcuts(ctx.lexical, transformers()));
      }
    },
  });
}

/** Headless conversion helpers (no DOM editing surface required). */
export function markdownToHtml(markdown: string, options: EditorOptions = {}): string {
  const editor = createEditor({ ...options, plugins: [...(options.plugins ?? []), markdownPlugin({ shortcuts: false })] });
  try {
    editor.import(markdown, "markdown");
    return editor.export("html");
  } finally {
    editor.destroy();
  }
}

export function htmlToMarkdown(html: string, options: EditorOptions = {}): string {
  const editor = createEditor({ ...options, plugins: [...(options.plugins ?? []), markdownPlugin({ shortcuts: false })] });
  try {
    editor.import(html, "html");
    return editor.export("markdown");
  } finally {
    editor.destroy();
  }
}
