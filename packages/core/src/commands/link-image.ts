import { $createLinkNode, $isLinkNode, $toggleLink } from "@lexical/link";
import { $findMatchingParent } from "@lexical/utils";
import {
  $createTextNode,
  $getSelection,
  $insertNodes,
  $isNodeSelection,
  $isRangeSelection,
  $setSelection,
  type BaseSelection,
} from "lexical";
import { $createInlineImageNode, $isInlineImageNode, type InlineImageNode } from "../blocks/inline-image-node";
import { formatShortcut } from "../keymap";
import { sanitizeUrl } from "../security/url";
import type { CommandDefinition, EditorInstance, KeyboardShortcut, MenuDefinition } from "../types";
import { openDialog } from "../ui/dialog";

function $currentLink() {
  const sel = $getSelection();
  if ($isRangeSelection(sel)) return $findMatchingParent(sel.anchor.getNode(), $isLinkNode);
  if ($isNodeSelection(sel)) {
    const node = sel.getNodes()[0];
    return node ? $findMatchingParent(node, $isLinkNode) : null;
  }
  return null;
}

function $selectedImage(): InlineImageNode | null {
  const sel = $getSelection();
  if (!$isNodeSelection(sel)) return null;
  const nodes = sel.getNodes();
  const first = nodes[0];
  return nodes.length === 1 && $isInlineImageNode(first) ? first : null;
}

/** Snapshot the selection so a dialog (which takes focus) can restore it. */
const saveSelection = (editor: EditorInstance): BaseSelection | null =>
  editor.lexical.read(() => $getSelection()?.clone() ?? null);

const inLink = (e: EditorInstance) => e.lexical.read(() => $currentLink() !== null);
const imageSelected = (e: EditorInstance) => e.lexical.read(() => $selectedImage() !== null);

function linkDialog(editor: EditorInstance): void {
  const saved = saveSelection(editor);
  const info = editor.lexical.read(() => {
    const link = $currentLink();
    const sel = $getSelection();
    return {
      url: link?.getURL() ?? "",
      newTab: link?.getTarget() === "_blank",
      needsText: !link && $isRangeSelection(sel) && sel.isCollapsed(),
    };
  });
  openDialog({
    editor,
    title: info.url ? "Edit link" : "Insert link",
    submitLabel: info.url ? "Update" : "Insert",
    fields: [
      { name: "url", label: "URL", type: "url", value: info.url, placeholder: "https://example.com" },
      ...(info.needsText ? [{ name: "text", label: "Text to display", value: "" }] : []),
      { name: "newTab", label: "Open in new tab", type: "checkbox" as const, value: info.newTab },
    ],
    onSubmit: (v) => {
      const url = sanitizeUrl(String(v.url));
      if (!url) return "Enter a valid web address (https://…), email (mailto:…) or phone (tel:…).";
      const target = v.newTab ? "_blank" : null;
      const rel = "noopener noreferrer";
      editor.lexical.update(() => {
        if (saved) $setSelection(saved.clone());
        const existing = $currentLink();
        if (existing) {
          existing.setURL(url);
          existing.setTarget(target);
          existing.setRel(rel);
        } else if (info.needsText) {
          const link = $createLinkNode(url, { target, rel });
          link.append($createTextNode(String(v.text) || url));
          $insertNodes([link]);
        } else {
          $toggleLink(url, { target, rel });
        }
      });
    },
  });
}

function imageDialog(editor: EditorInstance): void {
  const saved = saveSelection(editor);
  const current = editor.lexical.read(() => {
    const img = $selectedImage();
    if (!img) return null;
    const el = editor.lexical.getElementByKey(img.getKey())?.querySelector("img");
    const size = img.getSize();
    return {
      src: img.getSrc(),
      alt: img.getAlt(),
      width: size.width.replace(/px$/, "") || String(el?.offsetWidth || ""),
      height: size.height.replace(/px$/, "") || String(el?.offsetHeight || ""),
    };
  });
  const ratio =
    current && Number(current.width) && Number(current.height) ? Number(current.height) / Number(current.width) : null;
  openDialog({
    editor,
    title: current ? "Image properties" : "Insert image",
    submitLabel: current ? "Update" : "Insert",
    fields: [
      { name: "src", label: "Source", type: "url", value: current?.src ?? "", placeholder: "https://…/image.png" },
      {
        name: "alt",
        label: "Alternative description",
        value: current?.alt ?? "",
        help: "Describes the image for screen readers. Leave empty only for decorative images.",
      },
      { name: "width", label: "Width (px)", type: "number", min: 1, value: current?.width ?? "", inline: true },
      { name: "height", label: "Height (px)", type: "number", min: 1, value: current?.height ?? "" },
      { name: "lock", label: "Constrain proportions", type: "checkbox", value: true },
    ],
    onChange: (name, v, set) => {
      if (!v.lock || !ratio) return;
      if (name === "width" && Number(v.width)) set("height", String(Math.round(Number(v.width) * ratio)));
      if (name === "height" && Number(v.height)) set("width", String(Math.round(Number(v.height) / ratio)));
    },
    onSubmit: (v) => {
      const src = sanitizeUrl(String(v.src), { allowDataImages: true });
      if (!src) return "Enter a valid image address (https://…).";
      editor.lexical.update(() => {
        if (saved) $setSelection(saved.clone());
        const img = $selectedImage();
        if (img) {
          img.setSrc(src);
          img.setAlt(String(v.alt));
          img.setSize(String(v.width), String(v.height));
        } else {
          $insertNodes([$createInlineImageNode({ src, alt: String(v.alt), width: String(v.width), height: String(v.height) })]);
        }
      });
    },
  });
}

function describeArgs(args: unknown): string {
  if (args === undefined || args === null) return "";
  if (typeof args === "string" || typeof args === "number") return ` ${args}`;
  return "";
}

function helpDialog(editor: EditorInstance): void {
  const table = document.createElement("table");
  table.className = "ed-help";
  const caption = document.createElement("caption");
  caption.textContent = "Keyboard shortcuts";
  table.append(caption);
  const head = table.createTHead().insertRow();
  for (const h of ["Action", "Shortcut"]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = h;
    head.append(th);
  }
  const body = table.createTBody();
  const rows: Array<[string, string]> = [
    ["Bold / Italic / Underline", `${formatShortcut("Mod-b")} / ${formatShortcut("Mod-i")} / ${formatShortcut("Mod-u")}`],
    ["Undo / Redo", `${formatShortcut("Mod-z")} / ${formatShortcut("Mod-Shift-z")}`],
    ["Insert block", "/"],
    ["Context menu", "Shift+F10"],
  ];
  const commands = new Map(editor.registry.commands().map((c) => [c.id, c]));
  for (const s of editor.registry.shortcuts()) {
    if (typeof s.command !== "string") continue;
    const label = (commands.get(s.command)?.label ?? s.command) + describeArgs(s.args);
    rows.push([label, formatShortcut(s.keys)]);
  }
  for (const [action, keys] of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = action;
    const kbd = document.createElement("kbd");
    kbd.textContent = keys;
    tr.insertCell().append(kbd);
  }
  const wrap = document.createElement("div");
  wrap.className = "ed-help__wrap";
  wrap.append(table);
  openDialog({ editor, title: "Help", fields: [], content: wrap, submitLabel: "Close", hideCancel: true, onSubmit: () => {} });
}

export function createLinkImageCommands(): CommandDefinition[] {
  return [
    { id: "link.edit", label: "Link…", run: (editor) => linkDialog(editor) },
    { id: "link.remove", label: "Remove link", run: (editor) => editor.exec("link.toggle", null), isEnabled: inLink },
    {
      id: "link.open",
      label: "Open link",
      isEnabled: inLink,
      run: (editor) => {
        const url = editor.lexical.read(() => $currentLink()?.getURL() ?? null);
        const safe = url ? sanitizeUrl(url) : null;
        if (safe) window.open(safe, "_blank", "noopener,noreferrer");
      },
    },
    { id: "image.properties", label: "Image…", run: (editor) => imageDialog(editor) },
    { id: "help.shortcuts", label: "Help", run: (editor) => helpDialog(editor) },
    {
      id: "image.remove",
      label: "Remove image",
      isEnabled: imageSelected,
      run: (editor) =>
        editor.lexical.update(() => {
          $selectedImage()?.remove();
        }),
    },
  ];
}

export const linkImageShortcuts: KeyboardShortcut[] = [{ id: "link.edit:Mod-k", keys: "Mod-k", command: "link.edit" }];

export function createCoreContextMenus(): MenuDefinition[] {
  return [
    {
      id: "core.link-image",
      location: "context",
      order: 0,
      items: [
        { id: "link", label: "Link…", command: "link.edit", shortcut: "Mod-k" },
        { id: "link-open", label: "Open link", command: "link.open", when: inLink },
        { id: "link-remove", label: "Remove link", command: "link.remove", when: inLink },
        { id: "image", label: "Image…", command: "image.properties" },
        { id: "image-remove", label: "Remove image", command: "image.remove", when: imageSelected },
      ],
    },
  ];
}
