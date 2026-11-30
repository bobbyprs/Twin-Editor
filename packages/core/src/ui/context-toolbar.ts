import type { ContextToolbar, Dispose, EditorInstance } from "../types";
import { type RenderedToolbar, renderToolbar } from "./toolbar";

/**
 * Floating context toolbars (TinyMCE-style), e.g. the table toolbar under the
 * current table. The first registered toolbar whose `when()` passes is shown
 * below its `anchor()` element (above it if there is no room).
 * Ctrl+F9 moves focus into it; Escape returns to the text.
 */
// Works in browsers, and in DOM-less test/SSR environments without rAF.
const raf: (cb: () => void) => number =
  typeof requestAnimationFrame === "function"
    ? (cb) => requestAnimationFrame(cb)
    : (cb) => setTimeout(cb, 16) as unknown as number;
const caf: (id: number) => void =
  typeof cancelAnimationFrame === "function" ? (id) => cancelAnimationFrame(id) : (id) => clearTimeout(id);

export function createContextToolbars(editor: EditorInstance, root: HTMLElement): Dispose {
  const host = (root.closest(".ed-shell") as HTMLElement | null) ?? document.body;
  const wrap = document.createElement("div");
  wrap.className = "ed-ctx-toolbar";
  wrap.hidden = true;
  host.append(wrap);

  let currentId: string | null = null;
  let rendered: RenderedToolbar | null = null;
  let anchor: HTMLElement | null = null;
  let frame = 0;

  const active = (): ContextToolbar | null => {
    for (const t of editor.registry.contextToolbars()) {
      try {
        if (t.when(editor)) return t;
      } catch {
        /* ignore broken plugin predicates */
      }
    }
    return null;
  };

  const position = () => {
    if (!anchor || wrap.hidden) return;
    const r = anchor.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    if (r.bottom < rootRect.top || r.top > rootRect.bottom) {
      wrap.style.visibility = "hidden";
      return;
    }
    wrap.style.visibility = "";
    const w = wrap.offsetWidth;
    const h = wrap.offsetHeight;
    let top = r.bottom + 8;
    if (top + h > window.innerHeight - 4) top = Math.max(4, r.top - h - 8);
    // Centre under wide anchors; align to the left edge of narrow ones. Stay inside the editor.
    const ideal = w > r.width ? r.left : r.left + r.width / 2 - w / 2;
    const minLeft = Math.max(4, rootRect.left);
    const maxLeft = Math.min(window.innerWidth - 4, rootRect.right) - w;
    const left = Math.max(minLeft, Math.min(ideal, maxLeft));
    wrap.style.top = `${top}px`;
    wrap.style.left = `${left}px`;
  };

  const update = () => {
    caf(frame);
    frame = raf(() => {
      if (wrap.contains(document.activeElement)) {
        rendered?.sync();
        position();
        return;
      }
      const t = active();
      anchor = t ? t.anchor(editor) : null;
      if (!t || !anchor) {
        wrap.hidden = true;
        return;
      }
      if (t.id !== currentId) {
        rendered?.destroy();
        rendered = renderToolbar(editor, t.items, { label: t.label, className: "ed-toolbar ed-toolbar--context" });
        wrap.replaceChildren(rendered.element);
        currentId = t.id;
      } else rendered?.sync();
      wrap.hidden = false;
      position();
    });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.key === "F9" && !wrap.hidden) {
      e.preventDefault();
      rendered?.focus();
    }
  };
  root.addEventListener("keydown", onKey);
  window.addEventListener("scroll", position, true);
  window.addEventListener("resize", position);
  const unsubs = [
    editor.on("selectionChange", update),
    editor.on("change", update),
    editor.on("blur", () => {
      // Keep it while focus moves into the toolbar itself.
      setTimeout(() => {
        if (!wrap.contains(document.activeElement) && document.activeElement !== root) wrap.hidden = true;
      }, 0);
    }),
    editor.on("focus", update),
    editor.registry.subscribe(() => {
      currentId = null;
      update();
    }),
  ];
  update();
  return () => {
    caf(frame);
    for (const u of unsubs) u();
    root.removeEventListener("keydown", onKey);
    window.removeEventListener("scroll", position, true);
    window.removeEventListener("resize", position);
    rendered?.destroy();
    wrap.remove();
  };
}
