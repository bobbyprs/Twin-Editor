import { $getSelection, $setSelection, type BaseSelection } from "lexical";
import { formatShortcut } from "../keymap";
import type { Dispose, EditorInstance, ToolbarItem } from "../types";
import { icon } from "./icons";

/* ------------------------------------------------------------------ */
/* Popup (dropdowns, pickers, palettes)                                */
/* ------------------------------------------------------------------ */

interface Popup {
  el: HTMLElement;
  close(refocus?: boolean): void;
}

let activePopup: Popup | null = null;

function openPopup(anchor: HTMLElement, content: HTMLElement, host: HTMLElement): Popup {
  activePopup?.close();
  const el = document.createElement("div");
  el.className = "ed-popup";
  el.append(content);
  host.append(el);
  el.style.position = "fixed";
  const r = anchor.getBoundingClientRect();
  el.style.left = `${r.left}px`;
  el.style.top = `${r.bottom + 4}px`;
  const pr = el.getBoundingClientRect();
  if (pr.right > window.innerWidth - 4) el.style.left = `${Math.max(4, window.innerWidth - pr.width - 4)}px`;
  if (pr.bottom > window.innerHeight - 4) el.style.top = `${Math.max(4, r.top - pr.height - 4)}px`;
  anchor.setAttribute("aria-expanded", "true");

  const focusables = () => Array.from(el.querySelectorAll<HTMLElement>("[data-popup-item]"));
  const onKey = (e: KeyboardEvent) => {
    const list = focusables();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const cols = Number(content.dataset.columns || 1);
    const move = (d: number) => list[(i + d + list.length) % list.length]?.focus();
    if (e.key === "Escape") popup.close(true);
    else if (e.key === "ArrowDown") move(cols);
    else if (e.key === "ArrowUp") move(-cols);
    else if (e.key === "ArrowRight" && cols > 1) move(1);
    else if (e.key === "ArrowLeft" && cols > 1) move(-1);
    else if (e.key === "Home") list[0]?.focus();
    else if (e.key === "End") list[list.length - 1]?.focus();
    else if (e.key === "Tab") popup.close(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onOutside = (e: MouseEvent) => {
    if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) popup.close(false);
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onOutside, true);
  const popup: Popup = {
    el,
    close(refocus = false) {
      if (activePopup !== popup) return;
      activePopup = null;
      el.remove();
      anchor.setAttribute("aria-expanded", "false");
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onOutside, true);
      if (refocus) anchor.focus();
    },
  };
  activePopup = popup;
  queueMicrotask(() => (el.querySelector<HTMLElement>("[data-popup-item][aria-checked='true']") ?? focusables()[0])?.focus());
  return popup;
}

/* ------------------------------------------------------------------ */
/* Toolbar rendering                                                   */
/* ------------------------------------------------------------------ */

export interface ToolbarRenderOptions {
  label: string;
  className?: string;
  /** Enables the "…" overflow drawer (main toolbar). */
  overflow?: boolean;
}

export interface RenderedToolbar {
  element: HTMLElement;
  /** Refresh pressed/disabled/value state. */
  sync(): void;
  focus(): void;
  destroy(): void;
}

interface Control {
  root: HTMLElement;
  sync(): void;
}

/** Remember the editor selection while focus is in a popup; restore before running. */
function snapshot(editor: EditorInstance): BaseSelection | null {
  return editor.lexical.getEditorState().read(() => $getSelection()?.clone() ?? null);
}

function runWith(editor: EditorInstance, saved: BaseSelection | null, command: string, args: unknown) {
  if (saved) editor.lexical.update(() => $setSelection(saved.clone()), { discrete: true });
  editor.exec(command, args);
  editor.focus();
}

function makeButton(className: string, label: string, iconId?: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.tabIndex = -1;
  b.dataset.tbFocus = "";
  b.setAttribute("aria-label", label);
  const svg = icon(iconId);
  if (svg) b.append(svg);
  else b.textContent = label;
  // Keep the editor selection when clicking toolbar controls.
  b.addEventListener("mousedown", (e) => e.preventDefault());
  return b;
}

function tooltip(item: ToolbarItem): string {
  return item.shortcut ? `${item.label} (${formatShortcut(item.shortcut)})` : item.label;
}

function popupItem(label: string, role: string, preview?: string): HTMLButtonElement {
  const opt = document.createElement("button");
  opt.type = "button";
  opt.className = preview ? "ed-popup__tile" : "ed-popup__item";
  opt.setAttribute("role", role);
  opt.dataset.popupItem = "";
  opt.setAttribute("aria-label", label);
  opt.title = label;
  if (preview) {
    const pv = document.createElement("span");
    pv.className = "ed-popup__preview";
    pv.setAttribute("aria-hidden", "true");
    pv.textContent = preview;
    opt.append(pv);
  } else opt.textContent = label;
  opt.addEventListener("mousedown", (e) => e.preventDefault());
  return opt;
}

export function renderToolbar(
  editor: EditorInstance,
  items: readonly ToolbarItem[],
  options: ToolbarRenderOptions,
): RenderedToolbar {
  const host = () => (editor.lexical.getRootElement()?.closest(".ed-shell") as HTMLElement | null) ?? document.body;
  const bar = document.createElement("div");
  bar.className = options.className ?? "ed-toolbar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", options.label);
  const main = document.createElement("div");
  main.className = "ed-toolbar__main";
  bar.append(main);

  const commandMap = () => new Map(editor.registry.commands().map((c) => [c.id, c]));
  const controls: Control[] = [];
  const groups: HTMLElement[] = [];
  let lastGroupKey: string | undefined;
  let groupEl: HTMLElement | null = null;

  const isEnabled = (command: string) => {
    const cmd = commandMap().get(command);
    if (!cmd) return false;
    try {
      return cmd.isEnabled ? cmd.isEnabled(editor) : true;
    } catch {
      return false;
    }
  };
  const safeValue = (item: ToolbarItem): string => {
    try {
      return item.value?.(editor) ?? "";
    } catch {
      return "";
    }
  };

  function renderSelect(item: ToolbarItem): Control {
    const b = makeButton("ed-tb-select", item.label);
    b.textContent = "";
    const text = document.createElement("span");
    text.className = "ed-tb-select__text";
    b.append(text);
    const chevron = icon("chevron");
    if (chevron) b.append(chevron);
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");
    b.title = item.label;
    b.addEventListener("click", () => {
      const saved = snapshot(editor);
      const current = safeValue(item);
      const list = document.createElement("div");
      list.className = "ed-popup__menu";
      list.setAttribute("role", "menu");
      list.setAttribute("aria-label", item.label);
      const popup = openPopup(b, list, host());
      for (const choice of item.choices ?? []) {
        const opt = popupItem(choice.label, "menuitemradio");
        opt.setAttribute("aria-checked", String(choice.id === current));
        if (item.id === "font-family" && typeof choice.args === "string") opt.style.fontFamily = choice.args;
        opt.addEventListener("click", () => {
          popup.close();
          runWith(editor, saved, choice.command, choice.args);
        });
        list.append(opt);
      }
    });
    return {
      root: b,
      sync() {
        const value = safeValue(item);
        const choice = item.choices?.find((c) => c.id === value);
        text.textContent = choice?.label ?? (item.id === "blocks" ? "Paragraph" : (item.choices?.[0]?.label ?? item.label));
        b.setAttribute("aria-label", `${item.label}: ${text.textContent}`);
        b.disabled = !isEnabled(item.command);
      },
    };
  }

  function renderColor(item: ToolbarItem): Control {
    const wrap = document.createElement("span");
    wrap.className = "ed-tb-split";
    let last = item.id === "backcolor" ? "#f1c40f" : "#e03e2d";
    const mainBtn = makeButton("ed-toolbar__btn ed-tb-split__main", item.label, item.icon ?? item.id);
    mainBtn.title = item.label;
    const colorBar = document.createElement("span");
    colorBar.className = "ed-tb-colorbar";
    colorBar.style.background = last;
    mainBtn.append(colorBar);
    mainBtn.addEventListener("click", () => {
      editor.exec(item.command, last);
      editor.focus();
    });
    const arrow = makeButton("ed-toolbar__btn ed-tb-split__arrow", `${item.label} options`, "chevron");
    arrow.setAttribute("aria-haspopup", "true");
    arrow.setAttribute("aria-expanded", "false");
    arrow.addEventListener("click", () => {
      const saved = snapshot(editor);
      const wrapper = document.createElement("div");
      wrapper.dataset.columns = "7";
      wrapper.className = "ed-popup__colors";
      wrapper.setAttribute("role", "group");
      wrapper.setAttribute("aria-label", item.label);
      const popup = openPopup(arrow, wrapper, host());
      const pick = (color: string | null) => {
        popup.close();
        if (color) {
          last = color;
          colorBar.style.background = color;
        }
        runWith(editor, saved, item.command, color);
      };
      const palette = document.createElement("div");
      palette.className = "ed-popup__palette";
      for (const color of item.colors ?? []) {
        const sw = document.createElement("button");
        sw.type = "button";
        sw.className = "ed-swatch";
        sw.dataset.popupItem = "";
        sw.style.background = color;
        sw.setAttribute("aria-label", color);
        sw.title = color;
        sw.addEventListener("mousedown", (e) => e.preventDefault());
        sw.addEventListener("click", () => pick(color));
        palette.append(sw);
      }
      const footer = document.createElement("div");
      footer.className = "ed-popup__palette-footer";
      const remove = popupItem("Remove color", "button");
      remove.addEventListener("click", () => pick(null));
      const custom = document.createElement("input");
      custom.type = "color";
      custom.value = /^#[0-9a-f]{6}$/i.test(last) ? last : "#000000";
      custom.className = "ed-swatch-custom";
      custom.dataset.popupItem = "";
      custom.setAttribute("aria-label", "Custom color");
      custom.addEventListener("change", () => pick(custom.value));
      footer.append(remove, custom);
      wrapper.append(palette, footer);
    });
    wrap.append(mainBtn, arrow);
    return {
      root: wrap,
      sync() {
        const enabled = isEnabled(item.command);
        mainBtn.disabled = !enabled;
        arrow.disabled = !enabled;
      },
    };
  }

  function renderSplit(item: ToolbarItem, split: boolean): Control {
    const wrap = document.createElement("span");
    wrap.className = split ? "ed-tb-split" : "ed-tb-menu";
    const mainBtn = makeButton("ed-toolbar__btn ed-tb-split__main", item.label, item.icon ?? item.id);
    mainBtn.title = tooltip(item);
    const arrow = split ? makeButton("ed-toolbar__btn ed-tb-split__arrow", `${item.label} styles`, "chevron") : mainBtn;
    arrow.setAttribute("aria-haspopup", "menu");
    arrow.setAttribute("aria-expanded", "false");
    if (split) {
      mainBtn.addEventListener("click", () => {
        editor.exec(item.command, item.args);
        editor.focus();
      });
    }
    arrow.addEventListener("click", () => {
      const saved = snapshot(editor);
      const cols = item.columns ?? 1;
      const grid = document.createElement("div");
      grid.className = cols > 1 ? "ed-popup__grid" : "ed-popup__menu";
      grid.dataset.columns = String(cols);
      grid.style.setProperty("--ed-popup-columns", String(cols));
      grid.setAttribute("role", "menu");
      grid.setAttribute("aria-label", `${item.label} styles`);
      const popup = openPopup(arrow, grid, host());
      for (const choice of item.choices ?? []) {
        const opt = popupItem(choice.label, "menuitemradio", choice.preview);
        opt.setAttribute("aria-checked", String(editor.isActive(choice.command, choice.args)));
        opt.addEventListener("click", () => {
          popup.close();
          runWith(editor, saved, choice.command, choice.args);
        });
        grid.append(opt);
      }
    });
    wrap.append(mainBtn);
    if (split) wrap.append(arrow);
    return {
      root: wrap,
      sync() {
        const cmd = commandMap().get(item.command);
        if (cmd?.isActive) mainBtn.setAttribute("aria-pressed", String(editor.isActive(item.command, item.args)));
        const enabled = isEnabled(item.command);
        mainBtn.disabled = !enabled;
        arrow.disabled = !enabled;
      },
    };
  }

  function renderButton(item: ToolbarItem): Control {
    const b = makeButton("ed-toolbar__btn", item.label, item.icon ?? item.id);
    b.title = tooltip(item);
    if (item.shortcut) b.setAttribute("aria-keyshortcuts", item.shortcut.replace(/Mod/g, "Control").replace(/-/g, "+"));
    b.addEventListener("click", () => {
      editor.exec(item.command, item.args);
      editor.focus();
    });
    return {
      root: b,
      sync() {
        const cmd = commandMap().get(item.command);
        if (cmd?.isActive) b.setAttribute("aria-pressed", String(editor.isActive(item.command, item.args)));
        b.disabled = !isEnabled(item.command);
      },
    };
  }

  for (const item of items) {
    if (!groupEl || item.group !== lastGroupKey) {
      groupEl = document.createElement("div");
      groupEl.className = "ed-tb-group";
      groupEl.setAttribute("role", "group");
      groups.push(groupEl);
      main.append(groupEl);
      lastGroupKey = item.group;
    }
    const type = item.type ?? "button";
    const control =
      type === "select"
        ? renderSelect(item)
        : type === "color"
          ? renderColor(item)
          : type === "split" || type === "menu"
            ? renderSplit(item, type === "split")
            : renderButton(item);
    controls.push(control);
    groupEl.append(control.root);
  }

  /* ---- Roving tabindex across all visible controls ---- */
  const focusables = () =>
    Array.from(bar.querySelectorAll<HTMLElement>("[data-tb-focus]")).filter(
      (el) => !(el as HTMLButtonElement).disabled && !el.closest("[hidden]"),
    );
  let focusIndex = 0;
  const resetTabStop = () => {
    const list = focusables();
    const stop = Math.min(focusIndex, list.length - 1);
    bar.querySelectorAll<HTMLElement>("[data-tb-focus]").forEach((el) => {
      el.tabIndex = -1;
    });
    if (list[stop]) list[stop]!.tabIndex = 0;
  };
  bar.addEventListener("keydown", (e) => {
    const list = focusables();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % list.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + list.length) % list.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      editor.focus();
      return;
    } else if (e.key === "ArrowDown" && list[i]!.hasAttribute("aria-haspopup")) {
      e.preventDefault();
      list[i]!.click();
      return;
    } else return;
    e.preventDefault();
    focusIndex = next;
    resetTabStop();
    list[next]!.focus();
  });
  bar.addEventListener("focusin", (e) => {
    const i = focusables().indexOf(e.target as HTMLElement);
    if (i >= 0) {
      focusIndex = i;
      resetTabStop();
    }
  });

  /* ---- Overflow drawer ("…") ---- */
  let resizeObserver: ResizeObserver | null = null;
  if (options.overflow) {
    const moreBtn = makeButton("ed-toolbar__btn ed-toolbar__more", "More…", "more");
    moreBtn.title = "More…";
    moreBtn.setAttribute("aria-expanded", "false");
    const drawer = document.createElement("div");
    drawer.className = "ed-toolbar__drawer";
    drawer.id = `ed-drawer-${Math.random().toString(36).slice(2, 8)}`;
    drawer.hidden = true;
    moreBtn.setAttribute("aria-controls", drawer.id);
    const setOpen = (open: boolean) => {
      drawer.hidden = !open;
      moreBtn.setAttribute("aria-expanded", String(open));
      moreBtn.setAttribute("aria-pressed", String(open));
      resetTabStop();
    };
    moreBtn.addEventListener("click", () => setOpen(drawer.hidden === true));
    bar.append(moreBtn, drawer);
    const layout = () => {
      // Put every group back, then move trailing groups into the drawer until the row fits.
      for (const g of groups) main.append(g);
      moreBtn.hidden = true;
      if (main.scrollWidth <= main.clientWidth + 1) {
        setOpen(false);
        return;
      }
      moreBtn.hidden = false;
      const moved: HTMLElement[] = [];
      for (let i = groups.length - 1; i > 0 && main.scrollWidth > main.clientWidth + 1; i--) {
        moved.unshift(groups[i]!);
        groups[i]!.remove();
      }
      drawer.append(...moved);
      resetTabStop();
    };
    if (typeof ResizeObserver !== "undefined") {
      let last = -1;
      resizeObserver = new ResizeObserver(() => {
        if (bar.clientWidth !== last) {
          last = bar.clientWidth;
          layout();
        }
      });
      resizeObserver.observe(bar);
    }
  }

  const sync = () => {
    for (const c of controls) c.sync();
    resetTabStop();
  };
  sync();

  return {
    element: bar,
    sync,
    focus: () => {
      const list = focusables();
      list[Math.min(focusIndex, list.length - 1)]?.focus();
    },
    destroy: () => {
      resizeObserver?.disconnect();
      activePopup?.close();
      bar.remove();
    },
  };
}

/**
 * Accessible default toolbar (WAI-ARIA toolbar pattern) built from the
 * registry: buttons, split buttons (list styles), dropdown selects (blocks,
 * font, size), color palettes, and a "…" overflow drawer when space runs out.
 * Alt+F10 moves focus to the toolbar; Escape returns to the text.
 */
export function createToolbar(editor: EditorInstance, container: HTMLElement): Dispose {
  let rendered: RenderedToolbar | null = null;
  const render = () => {
    const next = renderToolbar(editor, editor.registry.toolbar(), { label: "Formatting", overflow: true });
    if (rendered) rendered.element.replaceWith(next.element);
    else container.prepend(next.element);
    rendered?.destroy();
    rendered = next;
  };
  render();
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey && e.key === "F10") {
      e.preventDefault();
      rendered?.focus();
    }
  };
  const offRoot = editor.lexical.registerRootListener((r, prev) => {
    prev?.removeEventListener("keydown", onKey);
    r?.addEventListener("keydown", onKey);
  });
  const unsubs = [
    editor.registry.subscribe(render),
    editor.on("selectionChange", () => rendered?.sync()),
    editor.on("change", () => rendered?.sync()),
    offRoot,
  ];
  return () => {
    for (const u of unsubs) u();
    editor.lexical.getRootElement()?.removeEventListener("keydown", onKey);
    rendered?.destroy();
  };
}
