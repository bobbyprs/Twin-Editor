import {
  $createNodeSelection,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isNodeSelection,
  $setSelection,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  KEY_ESCAPE_COMMAND,
  type LexicalEditor,
  mergeRegister,
} from "lexical";
import { $isInlineImageNode } from "./inline-image-node";

type Corner = "nw" | "ne" | "sw" | "se";
const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];
const MIN = 16;

/**
 * TinyMCE-style image resizing for inline images (pasted signatures, icons…):
 * click to select → corner handles → drag (aspect ratio kept; hold Shift for
 * free resize). Handles are buttons, so the keyboard works too:
 * ←/→ shrink/grow by 10px (Shift: 50px), Home resets to the natural size.
 * The overlay lives beside the editable root, never inside Lexical's DOM.
 */
export function registerInlineImageResizer(editor: LexicalEditor): () => void {
  let selectedKey: string | null = null;
  let overlay: HTMLDivElement | null = null;
  let badge: HTMLSpanElement | null = null;
  let dragging = false;

  const imgFor = (key: string | null): HTMLImageElement | null =>
    key ? (editor.getElementByKey(key)?.querySelector("img") ?? null) : null;

  const host = () => editor.getRootElement()?.parentElement ?? null;

  function ensureOverlay(): HTMLDivElement | null {
    const parent = host();
    if (!parent) return null;
    if (overlay && overlay.parentElement === parent) return overlay;
    overlay?.remove();
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    overlay = document.createElement("div");
    overlay.className = "ed-img-resizer";
    overlay.hidden = true;
    for (const corner of CORNERS) {
      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = `ed-img-resizer__handle ed-img-resizer__handle--${corner}`;
      handle.setAttribute("aria-label", "Resize image. Left and right arrow keys change the size, Home resets.");
      handle.addEventListener("pointerdown", (e) => startDrag(e, corner));
      handle.addEventListener("keydown", onHandleKey);
      overlay.append(handle);
    }
    badge = document.createElement("span");
    badge.className = "ed-img-resizer__size";
    badge.setAttribute("aria-live", "polite");
    overlay.append(badge);
    parent.append(overlay);
    return overlay;
  }

  function position(): void {
    const img = imgFor(selectedKey);
    const parent = host();
    if (!img || !parent || !selectedKey) {
      if (overlay) overlay.hidden = true;
      return;
    }
    const o = ensureOverlay();
    if (!o) return;
    const r = img.getBoundingClientRect();
    const p = parent.getBoundingClientRect();
    o.hidden = false;
    o.style.left = `${r.left - p.left + parent.scrollLeft}px`;
    o.style.top = `${r.top - p.top + parent.scrollTop}px`;
    o.style.width = `${r.width}px`;
    o.style.height = `${r.height}px`;
    if (badge) badge.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
  }

  function commit(width: number, height: number): void {
    const key = selectedKey;
    if (!key) return;
    editor.update(() => {
      const node = $getNodeByKey(key);
      if ($isInlineImageNode(node)) node.setSize(Math.round(width), Math.round(height));
    });
  }

  function startDrag(e: PointerEvent, corner: Corner): void {
    const img = imgFor(selectedKey);
    if (!img) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture?.(e.pointerId);
    dragging = true;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = img.offsetWidth || img.width;
    const startH = img.offsetHeight || img.height;
    const ratio = startH / Math.max(1, startW);
    const sx = corner.endsWith("e") ? 1 : -1;
    const sy = corner.startsWith("s") ? 1 : -1;
    let w = startW;
    let h = startH;

    const move = (m: PointerEvent) => {
      w = Math.max(MIN, startW + sx * (m.clientX - startX));
      h = m.shiftKey ? Math.max(MIN, startH + sy * (m.clientY - startY)) : Math.max(MIN, Math.round(w * ratio));
      // Live preview without touching the document until release.
      img.style.width = `${w}px`;
      img.style.height = `${h}px`;
      position();
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      dragging = false;
      commit(w, h);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  }

  function onHandleKey(e: KeyboardEvent): void {
    const img = imgFor(selectedKey);
    if (!img) return;
    const step = e.shiftKey ? 50 : 10;
    const w = img.offsetWidth || img.width;
    const h = img.offsetHeight || img.height;
    const ratio = h / Math.max(1, w);
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = w + step;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(MIN, w - step);
    else if (e.key === "Home" && img.naturalWidth) {
      e.preventDefault();
      commit(img.naturalWidth, img.naturalHeight);
      return;
    } else if (e.key === "Escape") {
      editor.focus();
      return;
    }
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    commit(next, Math.round(next * ratio));
  }

  function setSelected(key: string | null): void {
    if (key === selectedKey) {
      position();
      return;
    }
    if (selectedKey) editor.getElementByKey(selectedKey)?.classList.remove("selected");
    selectedKey = key;
    if (key) editor.getElementByKey(key)?.classList.add("selected");
    position();
  }

  const onViewportChange = () => {
    if (selectedKey && !dragging) position();
  };
  window.addEventListener("resize", onViewportChange);
  window.addEventListener("scroll", onViewportChange, true);

  return mergeRegister(
    editor.registerCommand(
      CLICK_COMMAND,
      (event) => {
        const target = event.target;
        if (!(target instanceof HTMLImageElement) || !target.closest(".ed-inline-image")) return false;
        editor.update(() => {
          const node = $getNearestNodeFromDOMNode(target);
          if (!$isInlineImageNode(node)) return;
          const selection = $createNodeSelection();
          selection.add(node.getKey());
          $setSelection(selection);
        });
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      KEY_ESCAPE_COMMAND,
      () => {
        if (!selectedKey) return false;
        editor.update(() => $setSelection(null));
        return true;
      },
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerUpdateListener(({ editorState }) => {
      const key = editorState.read(() => {
        const selection = $getSelection();
        if (!$isNodeSelection(selection)) return null;
        const nodes = selection.getNodes();
        return nodes.length === 1 && $isInlineImageNode(nodes[0]) ? nodes[0].getKey() : null;
      });
      // Re-render may have replaced the image element; re-apply state.
      if (key && selectedKey === key) editor.getElementByKey(key)?.classList.add("selected");
      setSelected(key);
    }),
    editor.registerRootListener((root) => {
      if (!root) {
        overlay?.remove();
        overlay = null;
      }
    }),
    () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
      overlay?.remove();
    },
  );
}
