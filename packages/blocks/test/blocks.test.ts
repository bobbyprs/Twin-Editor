import { createEditor, type EditorInstance } from "@nemotron/core";
import { afterEach, describe, expect, it } from "vitest";
import { blocksPlugin, type KanbanData, kanban, niceTicks, parseChartCsv, renderChart, sortTimeline, toChartCsv } from "../src";

let editor: EditorInstance;
afterEach(() => editor?.destroy());

const mounted = () => {
  editor = createEditor({
    plugins: [blocksPlugin({ mermaid: { load: async () => Promise.reject(new Error("not installed")) } })],
    features: { lazyRendering: false },
  });
  const root = document.createElement("div");
  document.body.append(root);
  editor.mount(root);
  return root;
};

describe("kanban state", () => {
  const board: KanbanData = {
    columns: [
      { id: "a", title: "To do", cards: [{ id: "1", title: "x" }] },
      { id: "b", title: "Done", cards: [] },
    ],
  };
  it("moves, shifts, adds and removes cards immutably", () => {
    const moved = kanban.shift(board, "1", 1);
    expect(moved.columns[1]!.cards.map((c) => c.id)).toEqual(["1"]);
    expect(board.columns[0]!.cards).toHaveLength(1);
    expect(kanban.shift(moved, "1", 1)).toEqual(moved);
    expect(kanban.addCard(board, "b", "y").columns[1]!.cards[0]!.title).toBe("y");
    expect(kanban.removeCard(board, "1").columns[0]!.cards).toHaveLength(0);
  });
});

describe("timeline", () => {
  it("sorts ISO dates chronologically, keeping free text after", () => {
    const items = [
      { id: "1", date: "2026-03-01", title: "b", description: "" },
      { id: "2", date: "Someday", title: "z", description: "" },
      { id: "3", date: "2025-12-31", title: "a", description: "" },
    ];
    expect(sortTimeline(items).map((i) => i.title)).toEqual(["a", "b", "z"]);
  });
});

describe("chart", () => {
  it("round-trips CSV and caps series at 4", () => {
    const parsed = parseChartCsv("label,A,B,C,D,E\nQ1,1,2,3,4,5\nQ2,2,3,4,5,6");
    expect(parsed.series).toHaveLength(4);
    expect(parsed.labels).toEqual(["Q1", "Q2"]);
    expect(parseChartCsv(toChartCsv(parsed))).toEqual(parsed);
  });
  it("computes nice ticks", () => {
    expect(niceTicks(27)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(0)).toEqual([0, 1]);
  });
  it("renders an accessible SVG with per-mark tooltips", () => {
    const svg = renderChart({ type: "bar", title: "Rev", labels: ["Q1", "Q2"], series: [{ name: "A", values: [1, 2] }] });
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.querySelector("title")?.textContent).toContain("Rev");
    expect(svg.querySelectorAll(".ed-chart__mark")).toHaveLength(2);
    expect(svg.querySelector(".ed-chart__mark title")?.textContent).toBe("A, Q1: 1");
  });
});

describe("blocks plugin", () => {
  it("registers all blocks with slash commands", () => {
    editor = createEditor({ plugins: [blocksPlugin()] });
    expect(editor.registry.blocks().map((b) => b.name)).toEqual(
      expect.arrayContaining(["mermaid", "kanban", "timeline", "chart", "faq"]),
    );
    const triggers = editor.registry.slashCommands().flatMap((s) => s.triggers);
    expect(triggers).toEqual(expect.arrayContaining(["mermaid", "kanban", "timeline", "chart", "faq", "flowchart"]));
  });

  it("renders blocks and updates kanban via keyboard-accessible buttons", async () => {
    const root = mounted();
    editor.blocks.insert("kanban");
    editor.blocks.insert("chart");
    editor.blocks.insert("faq");
    await Promise.resolve();
    expect(root.querySelectorAll(".ed-kanban__col")).toHaveLength(3);
    expect(root.querySelector(".ed-chart svg")).not.toBeNull();
    (root.querySelector('.ed-kanban__card button[aria-label^="Move"]') as HTMLButtonElement).click();
    await Promise.resolve();
    expect(root.querySelectorAll(".ed-kanban__col")[1]!.querySelectorAll(".ed-kanban__card")).toHaveLength(1);
    root.remove();
  });

  it("falls back to source text when mermaid is not installed", async () => {
    const root = mounted();
    editor.blocks.insert("mermaid", { source: "graph TD; A-->B" });
    await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelector(".ed-mermaid__fallback")?.textContent).toBe("graph TD; A-->B");
    root.remove();
  });

  it("escapes chart HTML export", () => {
    editor = createEditor({ plugins: [blocksPlugin()] });
    editor.blocks.insert("chart", {
      type: "bar",
      title: "<img src=x onerror=alert(1)>",
      labels: ["a"],
      series: [{ name: "s", values: [1] }],
    });
    const html = editor.export("html");
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain("&lt;img");
    expect(html).toContain("<caption>");
  });
});
