import type { EditorInstance } from "../types";

export type DialogValue = string | boolean;

export interface DialogField {
  name: string;
  label: string;
  type?: "text" | "url" | "number" | "color" | "select" | "checkbox";
  value?: DialogValue;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  /** Hint shown under the field. */
  help?: string;
  min?: number;
  /** Lay out side by side with the next field. */
  inline?: boolean;
}

export interface DialogOptions {
  title: string;
  fields: DialogField[];
  submitLabel?: string;
  /** Extra read-only content shown above the fields (e.g. a shortcuts table). */
  content?: Node;
  /** Hide the Cancel button (for informational dialogs). */
  hideCancel?: boolean;
  /** Return an error message to keep the dialog open. */
  onSubmit(values: Record<string, DialogValue>): string | void;
  /** Called on every field change (e.g. to keep width/height proportional). */
  onChange?(name: string, values: Record<string, DialogValue>, set: (name: string, value: DialogValue) => void): void;
  /** Where to mount (inherits theme tokens). Defaults to the editor shell. */
  editor?: EditorInstance;
}

let seq = 0;

/**
 * Small accessible modal dialog (WAI-ARIA dialog pattern): labelled fields,
 * focus trap, Escape to cancel, Enter to submit, focus restored to the editor.
 */
export function openDialog(options: DialogOptions): () => void {
  const id = `ed-dialog-${++seq}`;
  const root = options.editor?.lexical.getRootElement();
  const host = (root?.closest(".ed-shell") as HTMLElement | null) ?? root?.parentElement ?? document.body;
  const previouslyFocused = document.activeElement as HTMLElement | null;

  const backdrop = document.createElement("div");
  backdrop.className = "ed-dialog-backdrop";
  const dialog = document.createElement("form");
  dialog.className = "ed-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", `${id}-title`);
  dialog.noValidate = true;

  const title = document.createElement("h2");
  title.id = `${id}-title`;
  title.className = "ed-dialog__title";
  title.textContent = options.title;
  dialog.append(title);

  const body = document.createElement("div");
  body.className = "ed-dialog__body";
  if (options.content) body.append(options.content);
  dialog.append(body);

  const inputs = new Map<string, HTMLInputElement | HTMLSelectElement>();
  const values = (): Record<string, DialogValue> => {
    const out: Record<string, DialogValue> = {};
    for (const [name, el] of inputs)
      out[name] = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value.trim();
    return out;
  };
  const set = (name: string, value: DialogValue) => {
    const el = inputs.get(name);
    if (!el) return;
    if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = value === true;
    else el.value = String(value);
  };

  let row: HTMLDivElement | null = null;
  options.fields.forEach((field, i) => {
    const fieldId = `${id}-f${i}`;
    const wrap = document.createElement("div");
    wrap.className = `ed-dialog__field${field.type === "checkbox" ? " ed-dialog__field--check" : ""}`;
    const label = document.createElement("label");
    label.htmlFor = fieldId;
    label.textContent = field.label;

    let input: HTMLInputElement | HTMLSelectElement;
    if (field.type === "select") {
      const select = document.createElement("select");
      for (const opt of field.options ?? []) {
        const o = document.createElement("option");
        o.value = opt.value;
        o.textContent = opt.label;
        select.append(o);
      }
      select.value = String(field.value ?? "");
      input = select;
    } else {
      const el = document.createElement("input");
      el.type =
        field.type === "checkbox" ? "checkbox" : field.type === "number" ? "number" : field.type === "url" ? "url" : "text";
      if (field.type === "checkbox") el.checked = field.value === true;
      else el.value = String(field.value ?? "");
      if (field.placeholder) el.placeholder = field.placeholder;
      if (field.min !== undefined) el.min = String(field.min);
      input = el;
    }
    input.id = fieldId;
    input.name = field.name;
    input.className = "ed-dialog__input";
    input.addEventListener("input", () => options.onChange?.(field.name, values(), set));
    input.addEventListener("change", () => options.onChange?.(field.name, values(), set));
    inputs.set(field.name, input);

    if (field.type === "checkbox") wrap.append(input, label);
    else wrap.append(label, input);

    if (field.type === "color") {
      // Text input stays the source of truth; the swatch is a convenience.
      const swatch = document.createElement("input");
      swatch.type = "color";
      swatch.className = "ed-dialog__swatch";
      swatch.setAttribute("aria-label", `${field.label} picker`);
      if (/^#[0-9a-f]{6}$/i.test(String(field.value ?? ""))) swatch.value = String(field.value);
      swatch.addEventListener("input", () => {
        (input as HTMLInputElement).value = swatch.value;
        options.onChange?.(field.name, values(), set);
      });
      const group = document.createElement("div");
      group.className = "ed-dialog__color";
      wrap.lastElementChild?.remove();
      group.append(input, swatch);
      wrap.append(group);
    }
    if (field.help) {
      const help = document.createElement("small");
      help.className = "ed-dialog__help";
      help.textContent = field.help;
      wrap.append(help);
    }

    if (field.inline || row) {
      if (!row) {
        row = document.createElement("div");
        row.className = "ed-dialog__row";
        body.append(row);
      }
      row.append(wrap);
      if (!field.inline) row = null;
    } else body.append(wrap);
  });

  const error = document.createElement("p");
  error.className = "ed-dialog__error";
  error.setAttribute("role", "alert");
  dialog.append(error);

  const actions = document.createElement("div");
  actions.className = "ed-dialog__actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "ed-dialog__primary";
  submit.textContent = options.submitLabel ?? "Save";
  if (options.hideCancel) actions.append(submit);
  else actions.append(cancel, submit);
  dialog.append(actions);
  backdrop.append(dialog);
  host.append(backdrop);

  const close = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onKey, true);
    if (options.editor) options.editor.focus();
    else previouslyFocused?.focus?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>("input, select, button")).filter(
        (el) => !el.hasAttribute("disabled"),
      );
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  };
  document.addEventListener("keydown", onKey, true);
  cancel.addEventListener("click", close);
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) close();
  });
  dialog.addEventListener("submit", (e) => {
    e.preventDefault();
    const message = options.onSubmit(values());
    if (typeof message === "string" && message) {
      error.textContent = message;
      return;
    }
    close();
  });
  queueMicrotask(() => ((dialog.querySelector("input, select") as HTMLElement | null) ?? submit).focus());
  return close;
}
