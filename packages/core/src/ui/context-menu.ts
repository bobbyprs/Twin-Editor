import { $createNodeSelection, $getNearestNodeFromDOMNode, $setSelection } from "lexical";
import { $isInlineImageNode } from "../blocks/inline-image-node";
import { formatShortcut } from "../keymap";
import type { Dispose, EditorInstance, MenuItem } from "../types";

/**
 * Right-click context menu (WAI-ARIA menu pattern), TinyMCE-style.
 *
 * Content comes from the registry: every `registerMenu({ location: "context" })`
 * contributes a section, shown when its `when()` passes. Items may nest
 * (submenus), be hidden (`when`) or disabled (`isEnabled` / command `isEnabled`).
 *
 * Keyboard: Shift+F10 or the Menu key opens it at the caret; ↑/↓/Home/End move,
 * →/Enter open a submenu, ←/Esc close it, Enter/Space activate.
 * Ctrl+right-click (⌘ on macOS) shows the browser's native menu instead.
 */
export function createContextMenu(editor: EditorInstance, root: HTMLElement): Dispose {
  let open: HTMLElement[] = [];

  const closeAll = (refocus = false) => {
    for (const m of open) m.remove();
    open = [];
    document.removeEventListener("mousedown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", onBlur);
    if (refocus) editor.focus();
  };
  const onOutside = (e: MouseEvent) => {
    if (!open.some((m) => m.contains(e.target as Node))) closeAll();
  };
  const onBlur = () => closeAll();

  const visible = (items: MenuItem[]): MenuItem[] => {
    const out = items.filter((i) => !i.when || safe(() => i.when!(editor), false));
    // Trim leading/trailing/double separators.
    return out.filter((item, i) => !item.separator || (i > 0 && i < out.length - 1 && !out[i - 1]!.separator));
  };

  const enabled = (item: MenuItem): boolean => {
    if (item.isEnabled && !safe(() => item.isEnabled!(editor), false)) return false;
    if (item.command) {
      const cmd = editor.registry.commands().find((c) => c.id === item.command);
      if (!cmd) return false;
      if (cmd.isEnabled && !safe(() => cmd.isEnabled!(editor), false)) return false;
    }
    if (item.children) return visible(item.children).some((c) => !c.separator && enabled(c));
    return true;
  };

  function sections(): MenuItem[] {
    const out: MenuItem[] = [];
    for (const menu of editor.registry.menus("context")) {
      if (menu.when && !safe(() => menu.when!(editor), false)) continue;
      const items = visible(menu.items);
      if (items.length === 0) continue;
      if (out.length) out.push({ id: `sep-${menu.id}`, label: "", separator: true });
      out.push(...items);
    }
    return out;
  }

  function renderMenu(items: MenuItem[], x: number, y: number, level: number, label: string): HTMLElement {
    const host = (root.closest(".ed-shell") as HTMLElement | null) ?? document.body;
    const menu = document.createElement("div");
    menu.className = "ed-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label);
    menu.tabIndex = -1;

    for (const item of items) {
      if (item.separator) {
        const sep = document.createElement("div");
        sep.className = "ed-menu__sep";
        sep.setAttribute("role", "separator");
        menu.append(sep);
        continue;
      }
      const el = document.createElement("div");
      el.className = "ed-menu__item";
      el.setAttribute("role", "menuitem");
      el.tabIndex = -1;
      const isEnabled = enabled(item);
      if (!isEnabled) el.setAttribute("aria-disabled", "true");
      const text = document.createElement("span");
      text.className = "ed-menu__label";
      text.textContent = item.label;
      el.append(text);
      if (item.shortcut) {
        const kbd = document.createElement("span");
        kbd.className = "ed-menu__shortcut";
        kbd.textContent = formatShortcut(item.shortcut);
        el.append(kbd);
      }
      const children = item.children ? visible(item.children) : null;
      if (children?.length) {
        el.setAttribute("aria-haspopup", "menu");
        el.setAttribute("aria-expanded", "false");
        const arrow = document.createElement("span");
        arrow.className = "ed-menu__arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "›";
        el.append(arrow);
      }
      const openSub = () => {
        if (!children?.length || !isEnabled) return;
        closeFrom(level + 1);
        el.setAttribute("aria-expanded", "true");
        const r = el.getBoundingClientRect();
        const sub = renderMenu(children, r.right - 2, r.top - 4, level + 1, item.label);
        // Flip left if no room.
        const sr = sub.getBoundingClientRect();
        if (sr.right > window.innerWidth - 4) sub.style.left = `${Math.max(4, r.left - sr.width + 2)}px`;
        focusItem(sub, 0);
      };
      el.addEventListener("mouseenter", () => {
        el.focus();
        if (children?.length) openSub();
        else closeFrom(level + 1);
      });
      el.addEventListener("mousedown", (e) => e.preventDefault());
      el.addEventListener("click", () => {
        if (!isEnabled) return;
        if (children?.length) return openSub();
        activate(item);
      });
      (el as HTMLElement & { _open?: () => void })._open = openSub;
      (el as HTMLElement & { _activate?: () => void })._activate = () => (children?.length ? openSub() : activate(item));
      menu.append(el);
    }

    host.append(menu);
    menu.style.position = "fixed";
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth - 4) menu.style.left = `${Math.max(4, window.innerWidth - rect.width - 4)}px`;
    if (rect.bottom > window.innerHeight - 4) menu.style.top = `${Math.max(4, window.innerHeight - rect.height - 4)}px`;
    open[level]?.remove();
    open[level] = menu;
    return menu;
  }

  function closeFrom(level: number) {
    for (const m of open.splice(level)) m.remove();
    open[level - 1]?.querySelectorAll('[aria-expanded="true"]').forEach((el) => el.setAttribute("aria-expanded", "false"));
  }

  function items(menu: HTMLElement): HTMLElement[] {
    return Array.from(menu.querySelectorAll<HTMLElement>(":scope > [role=menuitem]"));
  }

  function focusItem(menu: HTMLElement, index: number) {
    const list = items(menu);
    if (!list.length) return;
    list[(index + list.length) % list.length]!.focus();
  }

  function activate(item: MenuItem) {
    closeAll(true);
    if (item.command) editor.exec(item.command, item.args);
  }

  function onKey(e: KeyboardEvent) {
    const level = open.length - 1;
    const menu = open[level];
    if (!menu) return;
    const list = items(menu);
    const current = list.indexOf(document.activeElement as HTMLElement);
    const el = list[current] as (HTMLElement & { _open?: () => void; _activate?: () => void }) | undefined;
    let handled = true;
    switch (e.key) {
      case "ArrowDown":
        focusItem(menu, current + 1);
        break;
      case "ArrowUp":
        focusItem(menu, current < 0 ? -1 : current - 1);
        break;
      case "Home":
        focusItem(menu, 0);
        break;
      case "End":
        focusItem(menu, -1);
        break;
      case "ArrowRight":
        el?._open?.();
        break;
      case "ArrowLeft":
        if (level > 0) {
          const parent = open[level - 1]!;
          closeFrom(level);
          (parent.querySelector('[aria-haspopup="menu"]:focus') as HTMLElement | null)?.focus() ??
            focusItem(
              parent,
              Math.max(
                0,
                items(parent).findIndex((i) => i.textContent === menu.getAttribute("aria-label")),
              ),
            );
        }
        break;
      case "Enter":
      case " ":
        if (el && el.getAttribute("aria-disabled") !== "true") el._activate?.();
        break;
      case "Escape":
        if (level > 0) {
          closeFrom(level);
          focusItem(open[level - 1]!, 0);
        } else closeAll(true);
        break;
      case "Tab":
        closeAll(true);
        break;
      default:
        handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function show(x: number, y: number) {
    closeAll();
    const list = sections();
    if (list.length === 0) return false;
    const menu = renderMenu(list, x, y, 0, "Context menu");
    document.addEventListener("mousedown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    focusItem(menu, 0);
    return true;
  }

  const onContextMenu = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey) return; // native menu escape hatch
    const target = e.target as HTMLElement;
    // Right-clicking an image selects it first, like a left click.
    const img = target.closest?.(".ed-inline-image img");
    if (img) {
      editor.lexical.update(
        () => {
          const node = $getNearestNodeFromDOMNode(img);
          if (!$isInlineImageNode(node)) return;
          const sel = $createNodeSelection();
          sel.add(node.getKey());
          $setSelection(sel);
        },
        { discrete: true },
      );
    }
    if (show(e.clientX, e.clientY)) e.preventDefault();
  };

  const onKeyboardOpen = (e: KeyboardEvent) => {
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      const sel = window.getSelection();
      const rect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : root.getBoundingClientRect();
      if (show(rect.left, rect.bottom + 4)) e.preventDefault();
    }
  };

  root.addEventListener("contextmenu", onContextMenu);
  root.addEventListener("keydown", onKeyboardOpen);
  return () => {
    closeAll();
    root.removeEventListener("contextmenu", onContextMenu);
    root.removeEventListener("keydown", onKeyboardOpen);
  };
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}
