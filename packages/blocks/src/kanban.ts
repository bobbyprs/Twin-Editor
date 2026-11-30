import { defineBlock } from "@nemotron/core";
import { button, el, isolate, uid } from "./dom";

export interface KanbanCard {
  id: string;
  title: string;
}
export interface KanbanColumn {
  id: string;
  title: string;
  cards: KanbanCard[];
}
export interface KanbanData extends Record<string, unknown> {
  columns: KanbanColumn[];
}

/** Pure state transitions (tested independently of the DOM). */
export const kanban = {
  addCard(d: KanbanData, columnId: string, title: string): KanbanData {
    return { columns: d.columns.map((c) => (c.id === columnId ? { ...c, cards: [...c.cards, { id: uid(), title }] } : c)) };
  },
  removeCard(d: KanbanData, cardId: string): KanbanData {
    return { columns: d.columns.map((c) => ({ ...c, cards: c.cards.filter((k) => k.id !== cardId) })) };
  },
  moveCard(d: KanbanData, cardId: string, toColumnId: string, toIndex?: number): KanbanData {
    let card: KanbanCard | undefined;
    const without = d.columns.map((c) => {
      const found = c.cards.find((k) => k.id === cardId);
      if (found) card = found;
      return { ...c, cards: c.cards.filter((k) => k.id !== cardId) };
    });
    if (!card) return d;
    return {
      columns: without.map((c) => {
        if (c.id !== toColumnId) return c;
        const cards = [...c.cards];
        cards.splice(toIndex ?? cards.length, 0, card!);
        return { ...c, cards };
      }),
    };
  },
  /** Move a card one column left (-1) or right (+1). */
  shift(d: KanbanData, cardId: string, delta: -1 | 1): KanbanData {
    const from = d.columns.findIndex((c) => c.cards.some((k) => k.id === cardId));
    const to = d.columns[from + delta];
    return from < 0 || !to ? d : kanban.moveCard(d, cardId, to.id);
  },
};

export function kanbanBlock() {
  return defineBlock<KanbanData>({
    name: "kanban",
    title: "Kanban board",
    description: "Columns of cards you can move",
    icon: "kanban",
    group: "Planning",
    keywords: ["board", "tasks", "trello", "todo"],
    commands: ["/kanban", "/board"],
    estimatedHeight: 280,
    defaultData: () => ({
      columns: [
        { id: uid(), title: "To do", cards: [{ id: uid(), title: "Draft spec" }] },
        { id: uid(), title: "In progress", cards: [] },
        { id: uid(), title: "Done", cards: [] },
      ],
    }),
    validate: (d): d is KanbanData =>
      Array.isArray((d as KanbanData).columns) &&
      (d as KanbanData).columns.every((c) => typeof c.title === "string" && Array.isArray(c.cards)),
    serializer: {
      toMarkdown: (d) =>
        d.columns
          .map((c) => `**${c.title}**\n${c.cards.map((k) => `- [${c === d.columns.at(-1) ? "x" : " "}] ${k.title}`).join("\n")}`)
          .join("\n\n"),
      toPlainText: (d) => d.columns.map((c) => `${c.title}: ${c.cards.map((k) => k.title).join(", ")}`).join("\n"),
    },
    render: (ctx) => {
      let data = ctx.data;
      const board = el("div", { class: "ed-kanban", role: "group", "aria-label": "Kanban board" });
      ctx.container.append(board);

      const draw = () => {
        board.replaceChildren();
        data.columns.forEach((col, ci) => {
          const list = el("ul", { class: "ed-kanban__cards", "aria-label": col.title });
          for (const card of col.cards) {
            const item = el("li", {
              class: "ed-kanban__card",
              draggable: ctx.editable ? "true" : undefined,
              "data-card": card.id,
            });
            item.append(el("span", { class: "ed-kanban__title", text: card.title }));
            if (ctx.editable) {
              const tools = el("span", { class: "ed-kanban__tools" });
              if (ci > 0)
                tools.append(
                  button(
                    "←",
                    () => ctx.update(kanban.shift(data, card.id, -1)),
                    `Move "${card.title}" to ${data.columns[ci - 1]!.title}`,
                  ),
                );
              if (ci < data.columns.length - 1)
                tools.append(
                  button(
                    "→",
                    () => ctx.update(kanban.shift(data, card.id, 1)),
                    `Move "${card.title}" to ${data.columns[ci + 1]!.title}`,
                  ),
                );
              tools.append(button("×", () => ctx.update(kanban.removeCard(data, card.id)), `Delete "${card.title}"`));
              item.append(tools);
              item.addEventListener("dragstart", (e) => e.dataTransfer?.setData("application/x-ed-card", card.id));
            }
            list.append(item);
          }
          const column = el(
            "section",
            { class: "ed-kanban__col", "aria-labelledby": `${ctx.blockId}-col-${col.id}` },
            el("h4", {
              id: `${ctx.blockId}-col-${col.id}`,
              class: "ed-kanban__head",
              text: `${col.title} (${col.cards.length})`,
            }),
            list,
          );
          if (ctx.editable) {
            column.addEventListener("dragover", (e) => {
              if (e.dataTransfer?.types.includes("application/x-ed-card")) e.preventDefault();
            });
            column.addEventListener("drop", (e) => {
              const id = e.dataTransfer?.getData("application/x-ed-card");
              if (!id) return;
              e.preventDefault();
              e.stopPropagation();
              ctx.update(kanban.moveCard(data, id, col.id));
            });
            const input = isolate(
              el("input", {
                type: "text",
                class: "ed-blk__input",
                placeholder: "+ Add card",
                "aria-label": `Add card to ${col.title}`,
              }),
            );
            input.addEventListener("keydown", (e) => {
              if (e.key === "Enter" && input.value.trim()) {
                e.preventDefault();
                ctx.update(kanban.addCard(data, col.id, input.value.trim()));
              }
            });
            column.append(input);
          }
          board.append(column);
        });
      };
      draw();
      return {
        update(next) {
          data = next;
          const focusedLabel = (document.activeElement as HTMLElement | null)?.getAttribute("aria-label");
          draw();
          if (focusedLabel) (board.querySelector(`[aria-label="${CSS.escape(focusedLabel)}"]`) as HTMLElement | null)?.focus();
        },
      };
    },
  });
}
