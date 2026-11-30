/**
 * Plugin SDK sugar.
 *
 * Two equivalent styles are supported:
 *
 *   // 1. Declarative plugin (recommended for packages)
 *   export const jiraPlugin = definePlugin({
 *     name: "@acme/jira",
 *     setup({ registerBlock }) { registerBlock(jiraCard); },
 *   });
 *   createEditor({ plugins: [jiraPlugin] });
 *
 *   // 2. Imperative registration against a live editor (apps, prototypes)
 *   const dispose = registerBlock(editor, jiraCard);
 *
 * Every function returns a Dispose that fully reverses the registration.
 */
import type {
  BlockData,
  BlockDefinition,
  CommandDefinition,
  ContextToolbar,
  Dispose,
  EditorInstance,
  EditorPlugin,
  FormatProvider,
  KeyboardShortcut,
  MenuDefinition,
  PluginContext,
  SlashCommand,
  ThemeDefinition,
  ToolbarItem,
} from "./types";

export function definePlugin(plugin: EditorPlugin): EditorPlugin {
  if (!/^[@a-z0-9][\w./-]*$/i.test(plugin.name)) {
    throw new Error(`[editor] Invalid plugin name "${plugin.name}". Use a package-style name like "@acme/editor-jira".`);
  }
  return plugin;
}

/** Identity helper that gives full type inference for block data. */
export function defineBlock<T extends BlockData>(def: BlockDefinition<T>): BlockDefinition<T> {
  return def;
}

let anon = 0;
function once(editor: EditorInstance, label: string, fn: (ctx: PluginContext) => void): Dispose {
  return editor.use({ name: `anonymous/${label}-${++anon}`, setup: fn });
}

export function registerPlugin(editor: EditorInstance, plugin: EditorPlugin): Dispose {
  return editor.use(plugin);
}

export function registerBlock<T extends BlockData>(editor: EditorInstance, def: BlockDefinition<T>): Dispose {
  return once(editor, `block-${def.name}`, (ctx) => ctx.registerBlock(def));
}

export function registerCommand<A>(editor: EditorInstance, def: CommandDefinition<A>): Dispose {
  return once(editor, `command-${def.id}`, (ctx) => ctx.registerCommand(def));
}

export function registerToolbarItem(editor: EditorInstance, item: ToolbarItem): Dispose {
  return once(editor, `toolbar-${item.id}`, (ctx) => ctx.registerToolbarItem(item));
}

export function registerSlashCommand(editor: EditorInstance, cmd: SlashCommand): Dispose {
  return once(editor, `slash-${cmd.id}`, (ctx) => ctx.registerSlashCommand(cmd));
}

export function registerKeyboardShortcut(editor: EditorInstance, shortcut: KeyboardShortcut): Dispose {
  return once(editor, `shortcut-${shortcut.keys}`, (ctx) => ctx.registerKeyboardShortcut(shortcut));
}

export function registerMenu(editor: EditorInstance, menu: MenuDefinition): Dispose {
  return once(editor, `menu-${menu.id}`, (ctx) => ctx.registerMenu(menu));
}

export function registerContextToolbar(editor: EditorInstance, toolbar: ContextToolbar): Dispose {
  return once(editor, `context-toolbar-${toolbar.id}`, (ctx) => ctx.registerContextToolbar(toolbar));
}

export function registerTheme(editor: EditorInstance, theme: ThemeDefinition): Dispose {
  return once(editor, `theme-${theme.name}`, (ctx) => ctx.registerTheme(theme));
}

export function registerFormat(editor: EditorInstance, provider: FormatProvider): Dispose {
  return once(editor, `format-${provider.format}`, (ctx) => ctx.registerFormat(provider));
}

/**
 * Nodes are fixed when the engine is built, so `registerNode` produces a
 * plugin to pass to createEditor() instead of mutating a live editor.
 */
export function registerNode(...nodes: NonNullable<EditorPlugin["nodes"]>): EditorPlugin {
  return { name: `anonymous/nodes-${++anon}`, nodes };
}
