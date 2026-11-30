import { CodeExtension } from "@lexical/code";
import {
  $getBlockById,
  $getBlockId,
  BlockIdExtension,
  buildEditorFromExtensions,
  HorizontalRuleExtension,
  TabIndentationExtension,
} from "@lexical/extension";
import { HistoryExtension } from "@lexical/history";
import { LinkExtension } from "@lexical/link";
import { $isListNode, CheckListExtension, ListExtension, ListNode } from "@lexical/list";
import { RichTextExtension } from "@lexical/rich-text";
import { TableExtension } from "@lexical/table";
import { $insertNodeToNearestRoot } from "@lexical/utils";
import {
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $parseSerializedNode,
  type AnyLexicalExtensionArgument,
  BLUR_COMMAND,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  configExtension,
  defineExtension,
  FOCUS_COMMAND,
  KEY_DOWN_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  mergeRegister,
  SELECTION_CHANGE_COMMAND,
} from "lexical";
import { BlockHost } from "./blocks/block-host";
import { $createBlockNode, $isBlockNode, BlockNode } from "./blocks/block-node";
import { CalloutNode } from "./blocks/callout-node";
import { InlineImageNode } from "./blocks/inline-image-node";
import { registerInlineImageResizer } from "./blocks/inline-image-resizer";
import { createBuiltinCommands } from "./commands/builtin";
import { createDefaultShortcuts, createDefaultSlashCommands } from "./commands/defaults";
import { createCoreContextMenus, createLinkImageCommands, linkImageShortcuts } from "./commands/link-image";
import { createDefaultToolbar } from "./commands/toolbar-defaults";
import { Emitter } from "./events";
import { matchShortcut, type ParsedShortcut, parseShortcut } from "./keymap";
import { now, SampleWindow } from "./metrics";
import { registerSecurePaste } from "./paste/secure-paste";
import { Registry } from "./registry";
import { sanitizeHtml } from "./security/sanitize";
import { sanitizeUrl } from "./security/url";
import { DEFAULT_LIMITS, validateSerializedTree } from "./security/validate";
import { createDocument, parseDocument } from "./serialization/document";
import { createCoreFormats } from "./serialization/formats";
import { createHtmlFidelityDOMConfig, installHtmlFidelity } from "./serialization/html-fidelity";
import { SlashController } from "./slash/controller";
import { lexicalThemeClasses, ThemeEngine } from "./theme/engine";
import type {
  BlockApi,
  BlockData,
  BlockDefinition,
  BlockSummary,
  BuiltinFeature,
  CommandDefinition,
  ContentLimits,
  ContextToolbar,
  Dispose,
  EditorDocument,
  EditorEvents,
  EditorInstance,
  EditorOptions,
  EditorPlugin,
  FormatProvider,
  KeyboardShortcut,
  MenuDefinition,
  PluginContext,
  RegistrySnapshot,
  SlashCommand,
  ThemeApi,
  ToolbarItem,
} from "./types";

const DEFAULT_FEATURES: Record<BuiltinFeature, boolean> = {
  history: true,
  lists: true,
  checklists: true,
  links: true,
  code: true,
  tables: true,
  callouts: true,
  horizontalRule: true,
  tabIndentation: true,
  securePaste: true,
  lazyRendering: true,
};

/** Order plugins so dependencies load first. Throws on cycles/missing deps. */
export function sortPlugins(plugins: readonly EditorPlugin[]): EditorPlugin[] {
  const byName = new Map(plugins.map((p) => [p.name, p]));
  if (byName.size !== plugins.length) {
    const dup = plugins.find((p, i) => plugins.findIndex((q) => q.name === p.name) !== i);
    throw new Error(`[editor] Plugin "${dup?.name}" was provided twice.`);
  }
  const out: EditorPlugin[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (p: EditorPlugin, trail: string[]) => {
    const s = state.get(p.name);
    if (s === "done") return;
    if (s === "visiting") throw new Error(`[editor] Plugin dependency cycle: ${[...trail, p.name].join(" → ")}`);
    state.set(p.name, "visiting");
    for (const dep of p.dependencies ?? []) {
      const d = byName.get(dep);
      if (!d) throw new Error(`[editor] Plugin "${p.name}" requires "${dep}", which is not installed.`);
      visit(d, [...trail, p.name]);
    }
    state.set(p.name, "done");
    out.push(p);
  };
  for (const p of plugins) visit(p, []);
  return out;
}

function registeredNodeTypes(lexical: LexicalEditor): Set<string> {
  // `_nodes` is internal but has been stable since Lexical 0.3.
  const nodes = (lexical as unknown as { _nodes?: Map<string, unknown> })._nodes;
  return new Set(nodes ? [...nodes.keys()] : []);
}

export function createEditor(options: EditorOptions = {}): EditorInstance {
  const features = { ...DEFAULT_FEATURES, ...options.features };
  const limits: ContentLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const reportError = (error: unknown) => {
    const err = error instanceof Error ? error : new Error(String(error));
    if (emitter.has("error")) emitter.emit("error", { error: err });
    if (options.onError) options.onError(err);
    else if (!emitter.has("error")) console.error(err);
  };
  const emitter = new Emitter<EditorEvents>(reportError);
  const sanitize = (html: string) =>
    sanitizeHtml(html, {
      allowedEmbedHosts: options.security?.allowedEmbedHosts ?? [],
      allowDataImages: options.security?.allowDataImages ?? true,
    });

  /* ---------------- Engine ---------------- */
  const plugins = sortPlugins(options.plugins ?? []);
  const deps: AnyLexicalExtensionArgument[] = [RichTextExtension, BlockIdExtension];
  if (features.history) deps.push(HistoryExtension);
  if (features.lists) deps.push(ListExtension);
  if (features.lists && features.checklists) deps.push(CheckListExtension);
  if (features.links) deps.push(configExtension(LinkExtension, { validateUrl: (url: string) => sanitizeUrl(url) !== null }));
  if (features.code) deps.push(CodeExtension);
  if (features.tables) {
    deps.push(
      configExtension(TableExtension, {
        hasCellMerge: true,
        hasCellBackgroundColor: true,
        hasTabHandler: true,
        hasHorizontalScroll: true,
        hasNestedTables: true, // email/newsletter layouts nest tables
      }),
    );
  }
  if (features.horizontalRule) deps.push(HorizontalRuleExtension);
  if (features.tabIndentation) deps.push(TabIndentationExtension);
  for (const p of plugins) deps.push(...(p.extensions ?? []));

  const lexical = buildEditorFromExtensions(
    defineExtension({
      name: "@nemotron/core",
      namespace: options.namespace ?? "editor",
      theme: lexicalThemeClasses,
      nodes: [BlockNode, InlineImageNode, ...(features.callouts ? [CalloutNode] : []), ...plugins.flatMap((p) => p.nodes ?? [])],
      // The builder does not forward `dom`; set it from init (see html-fidelity.ts).
      init: (editorConfig) => {
        (editorConfig as { dom?: unknown }).dom = createHtmlFidelityDOMConfig();
      },
      editable: options.editable ?? true,
      dependencies: deps,
      onError: (e: Error) => reportError(e),
    }),
  );

  installHtmlFidelity(lexical);

  /* ---------------- Registries ---------------- */
  const byOrder = (a: { order?: number }, b: { order?: number }) => (a.order ?? 0) - (b.order ?? 0);
  const blocks = new Registry<BlockDefinition>("Block", (b) => b.name);
  const commands = new Registry<CommandDefinition>("Command", (c) => c.id);
  const toolbar = new Registry<ToolbarItem>("Toolbar item", (t) => t.id, byOrder);
  const slash = new Registry<SlashCommand>("Slash command", (s) => s.id);
  const shortcuts = new Registry<KeyboardShortcut>("Keyboard shortcut", (k) => k.id ?? k.keys);
  const menus = new Registry<MenuDefinition>("Menu", (m) => m.id, byOrder);
  const contextToolbars = new Registry<ContextToolbar>("Context toolbar", (t) => t.id, byOrder);
  const formats = new Registry<FormatProvider>("Format", (f) => f.format);
  const themes = new ThemeEngine();
  const all = [blocks, commands, toolbar, slash, shortcuts, menus, contextToolbars, formats, themes.registry];

  const registry: RegistrySnapshot = {
    blocks: () => blocks.values(),
    commands: () => commands.values(),
    toolbar: () => toolbar.values(),
    slashCommands: () => slash.values(),
    shortcuts: () => shortcuts.values(),
    menus: (location) => (location ? menus.values().filter((m) => m.location === location) : menus.values()),
    contextToolbars: () => contextToolbars.values(),
    themes: () => themes.registry.values(),
    formats: () => formats.values(),
    subscribe: (fn) => mergeRegister(...all.map((r) => r.subscribe(fn))),
  };

  /* ---------------- Metrics ---------------- */
  const commandSamples = new SampleWindow();
  const updateSamples = new SampleWindow();
  let pendingExecStart: number | null = null;

  /* ---------------- Block API ---------------- */
  const blockApi: BlockApi = {
    definitions: () => blocks.values(),
    list() {
      return lexical.read(() =>
        $getRoot()
          .getChildren()
          .map((node): BlockSummary => {
            const summary: BlockSummary = {
              id: $getBlockId(node) ?? node.getKey(),
              type: node.getType(),
              text: node.getTextContent().slice(0, 200),
            };
            if ($isBlockNode(node)) summary.blockType = node.getBlockType();
            return summary;
          }),
      );
    },
    insert(name, data, opts) {
      const def = blocks.get(name);
      if (!def) throw new Error(`[editor] Unknown block "${name}". Register it with registerBlock() first.`);
      const merged = { ...def.defaultData(), ...data };
      if (def.validate && !def.validate(merged)) throw new Error(`[editor] Invalid data for block "${name}".`);
      let key = "";
      lexical.update(
        () => {
          const node = $createBlockNode(name, merged);
          key = node.getKey();
          const target = opts?.after ? $getBlockById(opts.after) : null;
          if (target) target.getTopLevelElementOrThrow().insertAfter(node);
          else if ($isRangeSelection($getSelection())) $insertNodeToNearestRoot(node);
          else $getRoot().append(node);
        },
        { discrete: true },
      );
      return lexical.read(() => {
        const node = lexical.getEditorState()._nodeMap.get(key);
        return (node && $getBlockId(node)) || key;
      });
    },
    remove(id) {
      let ok = false;
      lexical.update(
        () => {
          const node = $getBlockById(id);
          if (node) {
            node.remove();
            ok = true;
          }
        },
        { discrete: true },
      );
      return ok;
    },
    move(id, toIndex) {
      let ok = false;
      lexical.update(
        () => {
          const node = $getBlockById(id);
          if (!node) return;
          const root = $getRoot();
          const children = root.getChildren().filter((c) => c !== node);
          const index = Math.max(0, Math.min(children.length, toIndex));
          const anchor = children[index];
          if (anchor) anchor.insertBefore(node);
          else root.append(node);
          ok = true;
        },
        { discrete: true },
      );
      return ok;
    },
    moveBy(id, delta) {
      const index = blockApi.list().findIndex((b) => b.id === id);
      return index >= 0 && blockApi.move(id, index + delta);
    },
    duplicate(id) {
      let key: string | null = null;
      lexical.update(
        () => {
          const node = $getBlockById(id);
          if (!node) return;
          const json = node.exportJSON() as unknown as Record<string, unknown> & { $?: Record<string, unknown> };
          if (json.$) delete json.$.blockId; // a fresh id is assigned
          const copy = $parseSerializedNode(json as never) as LexicalNode;
          node.insertAfter(copy);
          key = copy.getKey();
        },
        { discrete: true },
      );
      if (!key) return null;
      return lexical.read(() => {
        const node = lexical.getEditorState()._nodeMap.get(key!);
        return (node && $getBlockId(node)) || key;
      });
    },
    getData(id) {
      return lexical.read(() => {
        const node = $getBlockById(id);
        return $isBlockNode(node) ? node.getData() : null;
      });
    },
    setData(id, data: BlockData) {
      let ok = false;
      lexical.update(
        () => {
          const node = $getBlockById(id);
          if (!$isBlockNode(node)) return;
          const def = blocks.get(node.getBlockType());
          if (def?.validate && !def.validate(data)) return;
          node.setData(data);
          ok = true;
        },
        { discrete: true },
      );
      return ok;
    },
  };

  const themeApi: ThemeApi = {
    current: () => themes.current(),
    set: (name) => themes.set(name),
    list: () => themes.registry.values(),
    attach: (el) => themes.attach(el),
  };

  /* ---------------- Instance ---------------- */
  let destroyed = false;
  const disposers: Dispose[] = [];
  let mountedRoot: HTMLElement | null = null;

  const slashController = new SlashController(lexical, slash, () => instance);

  const instance: EditorInstance = {
    lexical,
    registry,
    blocks: blockApi,
    theme: themeApi,
    slash: slashController,

    mount(element) {
      if (destroyed) throw new Error("[editor] Cannot mount a destroyed editor.");
      element.classList.add("ed-root");
      element.setAttribute("role", "textbox");
      element.setAttribute("aria-multiline", "true");
      if (options.ariaLabel) element.setAttribute("aria-label", options.ariaLabel);
      if (options.placeholder) element.setAttribute("data-placeholder", options.placeholder);
      element.spellcheck = true;
      // Lexical leaves contenteditable to the host (as React's <ContentEditable> does).
      const syncEditable = (editable: boolean) => {
        element.setAttribute("contenteditable", editable ? "true" : "false");
        element.setAttribute("aria-readonly", String(!editable));
      };
      syncEditable(lexical.isEditable());
      const offEditable = lexical.registerEditableListener(syncEditable);
      lexical.setRootElement(element);
      mountedRoot = element;
      const detachTheme = element.closest(".ed-shell") ? () => {} : themes.attach(element);
      blockHost.refresh();
      updateEmptyState();
      return () => {
        offEditable();
        element.removeAttribute("contenteditable");
        detachTheme();
        if (mountedRoot === element) {
          lexical.setRootElement(null);
          mountedRoot = null;
        }
      };
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      emitter.emit("destroy", undefined);
      for (const d of disposers.reverse()) {
        try {
          d();
        } catch (e) {
          reportError(e);
        }
      }
      blockHost.destroy();
      slashController.destroy();
      lexical.setRootElement(null);
      lexical.dispose();
      emitter.clear();
    },

    focus() {
      lexical.focus();
    },

    isEditable: () => lexical.isEditable(),
    setEditable: (editable) => lexical.setEditable(editable),

    exec(id, args) {
      const cmd = commands.get(id);
      if (!cmd) {
        reportError(new Error(`[editor] Unknown command "${id}".`));
        return false;
      }
      if (cmd.isEnabled && !cmd.isEnabled(instance)) return false;
      const t0 = now();
      pendingExecStart = t0;
      try {
        return cmd.run(instance, args as never) !== false;
      } catch (e) {
        reportError(e);
        return false;
      } finally {
        const durationMs = now() - t0;
        commandSamples.record(durationMs);
        if (emitter.has("command")) emitter.emit("command", { id, durationMs });
      }
    },

    isActive(id, args) {
      const cmd = commands.get(id);
      if (!cmd?.isActive) return false;
      try {
        return cmd.isActive(instance, args);
      } catch {
        return false;
      }
    },

    getDocument(): EditorDocument {
      return createDocument(lexical.read(() => lexical.getEditorState().toJSON()));
    },

    setDocument(doc) {
      const parsed = parseDocument(doc);
      const result = validateSerializedTree(parsed.content.root, registeredNodeTypes(lexical), limits);
      if (!result.ok) throw new Error(`[editor] Rejected document: ${result.errors.slice(0, 3).join(" ")}`);
      lexical.setEditorState(lexical.parseEditorState(parsed.content));
    },

    export(format) {
      const provider = formats.get(format);
      if (!provider) throw new Error(`[editor] No "${format}" exporter. ${hintFor(format)}`);
      return provider.export(instance);
    },

    import(content, format) {
      if (content.length > limits.maxCharacters * 2) {
        throw new Error(`[editor] Import exceeds limit (${content.length} > ${limits.maxCharacters * 2} chars).`);
      }
      const provider = formats.get(format);
      if (!provider?.import) throw new Error(`[editor] No "${format}" importer. ${hintFor(format)}`);
      provider.import(instance, content);
    },

    metrics: () => ({ commands: commandSamples.summary(), updates: updateSamples.summary() }),

    on: (event, handler) => emitter.on(event, handler),

    use(plugin) {
      const known = registeredNodeTypes(lexical);
      const missing = (plugin.nodes ?? []).filter((n) => {
        try {
          const klass = typeof n === "function" ? n : n.replace;
          return !known.has(klass.getType());
        } catch {
          return true;
        }
      });
      if (missing.length > 0 || (plugin.extensions?.length ?? 0) > 0) {
        throw new Error(
          `[editor] Plugin "${plugin.name}" declares nodes/extensions, which must be provided to createEditor({ plugins }) up front.`,
        );
      }
      return activate(plugin);
    },
  };

  /* ---------------- Plugin context ---------------- */
  function activate(plugin: EditorPlugin): Dispose {
    const owned: Dispose[] = [];
    const track = (d: Dispose) => {
      owned.push(d);
      return d;
    };
    const ctx: PluginContext = {
      editor: instance,
      lexical,
      registerBlock: (def) => track(registerBlock(def as unknown as BlockDefinition)),
      registerCommand: (def) => track(commands.register(def as CommandDefinition)),
      registerToolbarItem: (item) => track(toolbar.register(item)),
      registerSlashCommand: (cmd) => track(slash.register(cmd)),
      registerKeyboardShortcut: (s) => track(shortcuts.register(s)),
      registerMenu: (m) => track(menus.register(m)),
      registerContextToolbar: (t) => track(contextToolbars.register(t)),
      registerTheme: (t) => track(themes.register(t)),
      registerFormat: (f) => track(formats.register(f)),
      onDispose: (fn) => {
        owned.push(fn);
      },
    };
    try {
      const result = plugin.setup?.(ctx);
      if (typeof result === "function") owned.push(result);
    } catch (e) {
      for (const d of owned.reverse()) d();
      throw new Error(`[editor] Plugin "${plugin.name}" failed to set up: ${(e as Error).message}`);
    }
    const dispose = () => {
      for (const d of owned.splice(0).reverse()) {
        try {
          d();
        } catch (e) {
          reportError(e);
        }
      }
    };
    disposers.push(dispose);
    return dispose;
  }

  function registerBlock(def: BlockDefinition): Dispose {
    const owned = [blocks.register(def)];
    (def.commands ?? []).forEach((trigger, i) => {
      owned.push(
        slash.register({
          id: `block:${def.name}${i ? `:${i}` : ""}`,
          title: def.title ?? def.name,
          triggers: [trigger.replace(/^\//, "")],
          group: def.group ?? "Blocks",
          ...(def.description ? { description: def.description } : {}),
          ...(def.icon ? { icon: def.icon } : {}),
          ...(def.keywords ? { keywords: def.keywords } : {}),
          run: (editor) => {
            editor.blocks.insert(def.name);
          },
        }),
      );
    });
    emitter.emit("blockRegistered", { name: def.name });
    return () => {
      for (const d of owned) d();
    };
  }

  /* ---------------- Wiring ---------------- */
  const blockHost = new BlockHost(lexical, () => instance, blocks, {
    lazy: features.lazyRendering,
    sanitize,
    onError: reportError,
  });

  for (const c of createBuiltinCommands()) commands.register(c as CommandDefinition);
  for (const s of createDefaultSlashCommands()) {
    if (!features.callouts && s.id.startsWith("callout.")) continue;
    if (!features.tables && s.id === "table") continue;
    slash.register(s);
  }
  for (const k of createDefaultShortcuts()) shortcuts.register(k);
  for (const c of createLinkImageCommands()) commands.register(c);
  for (const k of linkImageShortcuts) shortcuts.register(k);
  for (const m of createCoreContextMenus()) menus.register(m);
  for (const t of createDefaultToolbar()) toolbar.register(t);
  for (const f of createCoreFormats(sanitize)) formats.register(f);

  const parsedShortcuts = new WeakMap<KeyboardShortcut, ParsedShortcut>();
  const parsed = (s: KeyboardShortcut) => {
    let p = parsedShortcuts.get(s);
    if (!p) {
      p = parseShortcut(s.keys);
      parsedShortcuts.set(s, p);
    }
    return p;
  };

  function updateEmptyState() {
    if (!mountedRoot) return;
    const empty = lexical.getEditorState().read(() => {
      const root = $getRoot();
      const first = root.getFirstChild();
      return root.getChildrenSize() <= 1 && (!first || (first.getType() === "paragraph" && first.getTextContent() === ""));
    });
    mountedRoot.toggleAttribute("data-empty", empty);
  }

  disposers.push(
    lexical.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        for (const s of shortcuts.values()) {
          if (!matchShortcut(parsed(s), event)) continue;
          const handled = typeof s.command === "function" ? s.command(instance, event) : instance.exec(s.command, s.args);
          if (handled !== false) {
            event.preventDefault();
            return true;
          }
        }
        return false;
      },
      COMMAND_PRIORITY_NORMAL,
    ),
    lexical.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (pendingExecStart !== null) {
        updateSamples.record(now() - pendingExecStart);
        pendingExecStart = null;
      }
      if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
      updateEmptyState();
      if (emitter.has("change")) {
        let cached: EditorDocument | null = null;
        emitter.emit("change", { document: () => (cached ??= instance.getDocument()) });
      }
    }),
    lexical.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        emitter.emit("selectionChange", undefined);
        return false;
      },
      COMMAND_PRIORITY_LOW,
    ),
    lexical.registerCommand(
      FOCUS_COMMAND,
      () => {
        emitter.emit("focus", undefined);
        return false;
      },
      COMMAND_PRIORITY_LOW,
    ),
    lexical.registerCommand(
      BLUR_COMMAND,
      () => {
        emitter.emit("blur", undefined);
        return false;
      },
      COMMAND_PRIORITY_LOW,
    ),
    themes.onChange((name) => emitter.emit("themeChange", { name })),
  );

  if (features.lists && features.checklists) {
    // Lexical renders check items as <li role="checkbox">, which leaves the <ul>
    // without list items (invalid ARIA). Expose check lists as a labelled group.
    disposers.push(
      lexical.registerMutationListener(ListNode, (mutations) => {
        lexical.getEditorState().read(() => {
          for (const [key, type] of mutations) {
            if (type === "destroyed") continue;
            const node = $getNodeByKey(key);
            const dom = lexical.getElementByKey(key);
            if (!$isListNode(node) || !dom) continue;
            if (node.getListType() === "check") {
              dom.setAttribute("role", "group");
              dom.setAttribute("aria-label", "Checklist");
            } else if (dom.getAttribute("role") === "group") {
              dom.removeAttribute("role");
              dom.removeAttribute("aria-label");
            }
          }
        });
      }),
    );
  }

  disposers.push(registerInlineImageResizer(lexical));

  if (features.securePaste) {
    disposers.push(
      registerSecurePaste(lexical, {
        sanitize,
        limits,
        knownTypes: () => registeredNodeTypes(lexical),
        onReject: (reason) => reportError(new Error(`[editor] Paste rejected: ${reason}`)),
      }),
    );
  }

  for (const plugin of plugins) activate(plugin);

  if (options.theme) themes.set(options.theme);

  if (options.initialContent !== undefined) {
    if (typeof options.initialContent === "string") {
      instance.import(options.initialContent, options.initialFormat ?? "html");
    } else {
      instance.setDocument(options.initialContent);
    }
  }

  return instance;
}

function hintFor(format: string): string {
  if (format === "markdown") return "Add the plugin from @nemotron/markdown.";
  if (format === "docx" || format === "pdf") return "Add the plugin from @nemotron/export.";
  return "Register a FormatProvider via registerFormat().";
}
