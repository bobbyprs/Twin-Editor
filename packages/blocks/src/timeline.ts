import { defineBlock } from "@nemotron/core";
import { button, el, isolate, uid } from "./dom";

export interface TimelineItem {
  id: string;
  /** ISO date (YYYY-MM-DD) or free text like "Q3 2026". */
  date: string;
  title: string;
  description: string;
}
export interface TimelineData extends Record<string, unknown> {
  items: TimelineItem[];
}

/** ISO dates sort chronologically; free-text dates keep their position after them. */
export function sortTimeline(items: TimelineItem[]): TimelineItem[] {
  const iso = (d: string) => (/^\d{4}-\d{2}(-\d{2})?$/.test(d) ? d : null);
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => {
      const x = iso(a.it.date);
      const y = iso(b.it.date);
      if (x && y) return x.localeCompare(y) || a.i - b.i;
      if (x) return -1;
      if (y) return 1;
      return a.i - b.i;
    })
    .map(({ it }) => it);
}

export function timelineBlock() {
  return defineBlock<TimelineData>({
    name: "timeline",
    title: "Timeline",
    description: "Milestones in chronological order",
    icon: "timeline",
    group: "Planning",
    keywords: ["roadmap", "milestones", "history", "schedule"],
    commands: ["/timeline", "/roadmap"],
    estimatedHeight: 200,
    defaultData: () => ({
      items: [{ id: uid(), date: new Date().toISOString().slice(0, 10), title: "Kick-off", description: "" }],
    }),
    validate: (d): d is TimelineData =>
      Array.isArray((d as TimelineData).items) && (d as TimelineData).items.every((i) => typeof i.title === "string"),
    serializer: {
      toMarkdown: (d) =>
        sortTimeline(d.items)
          .map((i) => `- **${i.date}** — ${i.title}${i.description ? `: ${i.description}` : ""}`)
          .join("\n"),
      toPlainText: (d) =>
        sortTimeline(d.items)
          .map((i) => `${i.date} ${i.title}`)
          .join("\n"),
    },
    render: (ctx) => {
      let data = ctx.data;
      const list = el("ol", { class: "ed-timeline", "aria-label": "Timeline" });
      ctx.container.append(list);
      const patch = (id: string, change: Partial<TimelineItem>) =>
        ctx.update({ items: data.items.map((i) => (i.id === id ? { ...i, ...change } : i)) });

      const draw = () => {
        list.replaceChildren();
        for (const item of sortTimeline(data.items)) {
          const li = el("li", { class: "ed-timeline__item" });
          if (ctx.editable) {
            const date = isolate(
              el("input", {
                class: "ed-blk__input ed-timeline__date",
                value: item.date,
                "aria-label": "Date",
                placeholder: "YYYY-MM-DD",
              }),
            );
            const title = isolate(
              el("input", { class: "ed-blk__input ed-timeline__title", value: item.title, "aria-label": "Milestone" }),
            );
            const desc = isolate(
              el("input", {
                class: "ed-blk__input",
                value: item.description,
                "aria-label": "Description",
                placeholder: "Details",
              }),
            );
            date.addEventListener("change", () => patch(item.id, { date: date.value.trim() }));
            title.addEventListener("change", () => patch(item.id, { title: title.value }));
            desc.addEventListener("change", () => patch(item.id, { description: desc.value }));
            li.append(
              date,
              title,
              desc,
              button("×", () => ctx.update({ items: data.items.filter((i) => i.id !== item.id) }), `Remove ${item.title}`),
            );
          } else {
            const time = el("time", { class: "ed-timeline__date", text: item.date });
            if (/^\d{4}-\d{2}/.test(item.date)) time.setAttribute("datetime", item.date);
            li.append(time, el("strong", { class: "ed-timeline__title", text: item.title }));
            if (item.description) li.append(el("p", { text: item.description }));
          }
          list.append(li);
        }
        if (ctx.editable) {
          ctx.container.querySelector(".ed-timeline__add")?.remove();
          const add = button(
            "+ Milestone",
            () =>
              ctx.update({
                items: [
                  ...data.items,
                  { id: uid(), date: new Date().toISOString().slice(0, 10), title: "New milestone", description: "" },
                ],
              }),
            "Add milestone",
          );
          add.classList.add("ed-timeline__add");
          ctx.container.append(add);
        }
      };
      draw();
      return {
        update(next) {
          data = next;
          if (ctx.container.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;
          draw();
        },
      };
    },
  });
}
