/**
 * @nemotron/core — framework-agnostic editor runtime built on Lexical.
 *
 * Tree-shaking: the package is `sideEffects: false`; UI helpers
 * (createEditorUI, createToolbar, createSlashMenu) are only bundled if used.
 */

// Blocks
export { $createBlockNode, $isBlockNode, type BlockDecoration, BlockNode, type SerializedBlockNode } from "./blocks/block-node";
export {
  $createCalloutNode,
  $isCalloutNode,
  CALLOUT_VARIANTS,
  CalloutNode,
  type CalloutVariant,
  type SerializedCalloutNode,
} from "./blocks/callout-node";
export {
  $createInlineImageNode,
  $isInlineImageNode,
  InlineImageNode,
  type InlineImagePayload,
  type SerializedInlineImageNode,
} from "./blocks/inline-image-node";
export { registerInlineImageResizer } from "./blocks/inline-image-resizer";
// Commands
export { $anchorBlock, $selectedBlocks, $toggleCallout } from "./commands/builtin";
export { createEditor, sortPlugins } from "./editor";
export { Emitter } from "./events";
export { formatShortcut, matchShortcut, type ParsedShortcut, parseShortcut } from "./keymap";
export { DuplicateRegistrationError, Registry } from "./registry";
export {
  defineBlock,
  definePlugin,
  registerBlock,
  registerCommand,
  registerContextToolbar,
  registerFormat,
  registerKeyboardShortcut,
  registerMenu,
  registerNode,
  registerPlugin,
  registerSlashCommand,
  registerTheme,
  registerToolbarItem,
} from "./sdk";
// Security
export * from "./security";
// Serialization
export {
  createDocument,
  type DocumentMigration,
  isEditorDocument,
  migrateDocument,
  parseDocument,
  registerDocumentMigration,
} from "./serialization/document";
export { $appendBlocks, $ensureNotEmpty, $exportPlainText, $importPlainText } from "./serialization/formats";
export {
  $getElementStyle,
  $setElementStyle,
  elementStyleState,
  installHtmlFidelity,
  layoutTableState,
  presentationCss,
} from "./serialization/html-fidelity";
// Slash, keymap, theme
export { detectSlashQuery, fuzzyScore, matchSlashCommands, scoreSlashCommand } from "./slash/matcher";
export { BUILTIN_THEMES, darkTheme, highContrastTheme, lexicalThemeClasses, lightTheme, ThemeEngine } from "./theme/engine";
export * from "./types";
export { createContextMenu } from "./ui/context-menu";
export { createContextToolbars } from "./ui/context-toolbar";
export { type DialogField, type DialogOptions, type DialogValue, openDialog } from "./ui/dialog";
// Optional vanilla UI
export { createEditorUI, type EditorUIOptions } from "./ui/shell";
export { createSlashMenu } from "./ui/slash-menu";
export { createToolbar, type RenderedToolbar, renderToolbar, type ToolbarRenderOptions } from "./ui/toolbar";
