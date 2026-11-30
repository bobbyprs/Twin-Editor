/**
 * Shortcut grammar: modifiers joined by "-" then a key.
 *   "Mod-b"  "Mod-Shift-7"  "Alt-ArrowUp"  "Mod-Alt-1"
 * `Mod` is Cmd on Apple platforms and Ctrl elsewhere.
 */
export interface ParsedShortcut {
  key: string;
  mod: boolean;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

export function parseShortcut(keys: string): ParsedShortcut {
  const parts = keys.split(/-(?!$)/);
  const key = parts.pop();
  if (!key) throw new Error(`[editor] Invalid shortcut "${keys}".`);
  const result: ParsedShortcut = { key, mod: false, ctrl: false, meta: false, alt: false, shift: false };
  for (const raw of parts) {
    const m = raw.toLowerCase();
    if (m === "mod") result.mod = true;
    else if (m === "ctrl" || m === "control") result.ctrl = true;
    else if (m === "cmd" || m === "meta") result.meta = true;
    else if (m === "alt" || m === "option") result.alt = true;
    else if (m === "shift") result.shift = true;
    else throw new Error(`[editor] Unknown modifier "${raw}" in shortcut "${keys}".`);
  }
  return result;
}

export const IS_APPLE_PLATFORM =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

function keyMatches(expected: string, event: KeyboardEvent): boolean {
  const exp = expected.toLowerCase();
  if (event.key.toLowerCase() === exp) return true;
  // Layout-independent fallback for digits/letters when Shift/Alt alter `key`.
  if (/^[a-z0-9]$/.test(exp)) {
    return event.code === `Key${exp.toUpperCase()}` || event.code === `Digit${exp}`;
  }
  return false;
}

export function matchShortcut(s: ParsedShortcut, event: KeyboardEvent, apple = IS_APPLE_PLATFORM): boolean {
  const wantCtrl = s.ctrl || (s.mod && !apple);
  const wantMeta = s.meta || (s.mod && apple);
  return (
    event.ctrlKey === wantCtrl &&
    event.metaKey === wantMeta &&
    event.altKey === s.alt &&
    event.shiftKey === s.shift &&
    keyMatches(s.key, event)
  );
}

/** Human-readable label: "⌘⇧7" on Apple, "Ctrl+Shift+7" elsewhere. */
export function formatShortcut(keys: string, apple = IS_APPLE_PLATFORM): string {
  const s = parseShortcut(keys);
  const key = s.key.length === 1 ? s.key.toUpperCase() : s.key.replace(/^Arrow/, "");
  if (apple) {
    return `${s.ctrl ? "⌃" : ""}${s.alt ? "⌥" : ""}${s.shift ? "⇧" : ""}${s.mod || s.meta ? "⌘" : ""}${key}`;
  }
  return [s.mod || s.ctrl ? "Ctrl" : "", s.meta ? "Win" : "", s.alt ? "Alt" : "", s.shift ? "Shift" : "", key]
    .filter(Boolean)
    .join("+");
}
