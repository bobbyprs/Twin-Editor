/** Tiny DOM helpers shared by the blocks (no framework, no innerHTML of user data). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | undefined> = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === "text") node.textContent = String(v);
    else if (k === "value" && "value" in node) (node as HTMLInputElement).value = String(v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  node.append(...children);
  return node;
}

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | undefined> = {},
  ...children: Array<Node | string>
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) node.setAttribute(k, String(v));
  node.append(...children);
  return node;
}

export function button(label: string, onClick: () => void, aria = label): HTMLButtonElement {
  const b = el("button", { type: "button", class: "ed-blk__btn", "aria-label": aria, title: aria, text: label });
  b.addEventListener("click", onClick);
  return b;
}

/** Keep editor shortcuts from firing while typing inside a block's own inputs. */
export function isolate<T extends HTMLElement>(input: T): T {
  input.addEventListener("keydown", (e) => e.stopPropagation());
  input.addEventListener("paste", (e) => e.stopPropagation());
  return input;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number): (...a: A) => void {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}
