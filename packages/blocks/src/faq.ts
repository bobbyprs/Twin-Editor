import { defineBlock, escapeHtml } from "@nemotron/core";
import { button, el, isolate, uid } from "./dom";

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}
export interface FaqData extends Record<string, unknown> {
  items: FaqItem[];
}

/** FAQ / accordion using native <details>: keyboard + screen-reader support for free. */
export function faqBlock() {
  return defineBlock<FaqData>({
    name: "faq",
    title: "FAQ",
    description: "Collapsible questions and answers",
    icon: "faq",
    group: "Basic blocks",
    keywords: ["accordion", "toggle", "questions", "collapsible"],
    commands: ["/faq", "/accordion"],
    estimatedHeight: 120,
    defaultData: () => ({ items: [{ id: uid(), question: "What is this?", answer: "An answer." }] }),
    validate: (d): d is FaqData => Array.isArray((d as FaqData).items),
    serializer: {
      toHTML: (d) =>
        d.items
          .map((i) => `<details><summary>${escapeHtml(i.question)}</summary><p>${escapeHtml(i.answer)}</p></details>`)
          .join(""),
      toMarkdown: (d) => d.items.map((i) => `**${i.question}**\n\n${i.answer}`).join("\n\n"),
      toPlainText: (d) => d.items.map((i) => `Q: ${i.question}\nA: ${i.answer}`).join("\n"),
    },
    render: (ctx) => {
      let data = ctx.data;
      const wrap = el("div", { class: "ed-faq" });
      ctx.container.append(wrap);
      const patch = (id: string, change: Partial<FaqItem>) =>
        ctx.update({ items: data.items.map((i) => (i.id === id ? { ...i, ...change } : i)) });
      const draw = () => {
        wrap.replaceChildren();
        for (const item of data.items) {
          if (ctx.editable) {
            const q = isolate(el("input", { class: "ed-blk__input ed-faq__q", value: item.question, "aria-label": "Question" }));
            const a = isolate(el("textarea", { class: "ed-blk__input", rows: 2, value: item.answer, "aria-label": "Answer" }));
            q.addEventListener("change", () => patch(item.id, { question: q.value }));
            a.addEventListener("change", () => patch(item.id, { answer: a.value }));
            wrap.append(
              el(
                "div",
                { class: "ed-faq__item" },
                q,
                a,
                button("×", () => ctx.update({ items: data.items.filter((i) => i.id !== item.id) }), `Remove "${item.question}"`),
              ),
            );
          } else {
            wrap.append(
              el("details", { class: "ed-faq__item" }, el("summary", { text: item.question }), el("p", { text: item.answer })),
            );
          }
        }
        if (ctx.editable)
          wrap.append(
            button(
              "+ Question",
              () => ctx.update({ items: [...data.items, { id: uid(), question: "", answer: "" }] }),
              "Add question",
            ),
          );
      };
      draw();
      return {
        update(next) {
          data = next;
          if (wrap.contains(document.activeElement) && document.activeElement?.matches("input,textarea")) return;
          draw();
        },
      };
    },
  });
}
