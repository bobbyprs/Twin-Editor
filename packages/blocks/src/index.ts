import { definePlugin, type EditorPlugin } from "@nemotron/core";
import { chartBlock } from "./chart";
import { faqBlock } from "./faq";
import { kanbanBlock } from "./kanban";
import { type MermaidOptions, mermaidBlock } from "./mermaid";
import { timelineBlock } from "./timeline";

export * from "./chart";
export * from "./faq";
export * from "./kanban";
export * from "./mermaid";
export * from "./timeline";

export interface BlocksPluginOptions {
  mermaid?: MermaidOptions | false;
  kanban?: boolean;
  timeline?: boolean;
  chart?: boolean;
  faq?: boolean;
}

/** All Notion-style extra blocks. Each is also exported individually for tree-shaking. */
export function blocksPlugin(options: BlocksPluginOptions = {}): EditorPlugin {
  return definePlugin({
    name: "@nemotron/blocks",
    setup(ctx) {
      if (options.mermaid !== false) ctx.registerBlock(mermaidBlock(options.mermaid || {}));
      if (options.kanban !== false) ctx.registerBlock(kanbanBlock());
      if (options.timeline !== false) ctx.registerBlock(timelineBlock());
      if (options.chart !== false) ctx.registerBlock(chartBlock());
      if (options.faq !== false) ctx.registerBlock(faqBlock());
    },
  });
}
