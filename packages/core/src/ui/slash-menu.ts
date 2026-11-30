import type { Dispose, EditorInstance, SlashState } from "../types";

let menuSeq = 0;

/**
 * Default slash menu renderer (WAI-ARIA combobox/listbox pattern).
 * The editable root acts as the combobox: it gets aria-expanded,
 * aria-controls and aria-activedescendant, so screen readers announce the
 * highlighted command while focus stays in the text.
 */
export function createSlashMenu(editor: EditorInstance, root: HTMLElement): Dispose {
  const id = `ed-slash-${++menuSeq}`;
  const menu = document.createElement("div");
  menu.className = "ed-slash";
  menu.id = id;
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", "Insert block");
  menu.hidden = true;

  const live = document.createElement("div");
  live.className = "ed-visually-hidden";
  live.setAttribute("aria-live", "polite");

  const host = root.closest(".ed-shell") ?? document.body;
  host.append(menu, live);

  const editable = () => editor.lexical.getRootElement();

  const render = (state: SlashState) => {
    const el = editable();
    if (!state.open || state.items.length === 0) {
      menu.hidden = true;
      el?.removeAttribute("aria-activedescendant");
      el?.setAttribute("aria-expanded", "false");
      if (state.open) live.textContent = "No matching commands";
      return;
    }
    menu.replaceChildren();
    let lastGroup: string | undefined;
    state.items.forEach(({ command }, i) => {
      if (command.group && command.group !== lastGroup) {
        const heading = document.createElement("div");
        heading.className = "ed-slash__group";
        heading.setAttribute("role", "presentation");
        heading.textContent = command.group;
        menu.append(heading);
        lastGroup = command.group;
      }
      const option = document.createElement("div");
      option.id = `${id}-opt-${i}`;
      option.className = "ed-slash__item";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(i === state.activeIndex));
      const title = document.createElement("span");
      title.className = "ed-slash__title";
      title.textContent = command.title;
      option.append(title);
      if (command.description) {
        const desc = document.createElement("span");
        desc.className = "ed-slash__desc";
        desc.textContent = command.description;
        option.append(desc);
      }
      option.addEventListener("mousedown", (e) => {
        e.preventDefault();
        editor.slash.select(i);
      });
      option.addEventListener("mousemove", () => {
        if (editor.slash.getState().activeIndex !== i) editor.slash.move(i - editor.slash.getState().activeIndex);
      });
      menu.append(option);
    });
    menu.hidden = false;
    el?.setAttribute("aria-controls", id);
    el?.setAttribute("aria-expanded", "true");
    el?.setAttribute("aria-activedescendant", `${id}-opt-${state.activeIndex}`);
    menu.querySelector(`#${id}-opt-${state.activeIndex}`)?.scrollIntoView?.({ block: "nearest" });
    live.textContent = `${state.items.length} commands available`;
    position(state);
  };

  const position = (state: SlashState) => {
    const r = state.anchorRect;
    if (!r) return;
    const width = 300;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = r.bottom + 6;
    const fitsBelow = below + 320 < window.innerHeight;
    menu.style.position = "fixed";
    menu.style.left = `${left}px`;
    menu.style.top = fitsBelow ? `${below}px` : "";
    menu.style.bottom = fitsBelow ? "" : `${window.innerHeight - r.top + 6}px`;
  };

  const unsub = editor.slash.subscribe(render);
  return () => {
    unsub();
    menu.remove();
    live.remove();
  };
}
