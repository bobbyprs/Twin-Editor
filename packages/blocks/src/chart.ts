import { defineBlock, escapeHtml } from "@nemotron/core";
import { debounce, el, isolate, svg } from "./dom";

export interface ChartSeries {
  name: string;
  values: number[];
}
export interface ChartData extends Record<string, unknown> {
  type: "bar" | "line";
  title: string;
  labels: string[];
  series: ChartSeries[];
}

/** Max series: beyond 4, fold into "Other" or split charts (fixed palette order, never cycled). */
export const MAX_SERIES = 4;

/** CSV ⇄ data. First row: "label,Series A,Series B". */
export function parseChartCsv(csv: string): Pick<ChartData, "labels" | "series"> {
  const rows = csv
    .trim()
    .split(/\r?\n/)
    .map((r) => r.split(/[,\t]/).map((c) => c.trim()));
  const [header = [], ...body] = rows;
  const names = header.slice(1, 1 + MAX_SERIES);
  return {
    labels: body.map((r) => r[0] ?? ""),
    series: names.map((name, i) => ({ name: name || `Series ${i + 1}`, values: body.map((r) => Number(r[i + 1]) || 0) })),
  };
}

export function toChartCsv(d: Pick<ChartData, "labels" | "series">): string {
  return [
    ["label", ...d.series.map((s) => s.name)],
    ...d.labels.map((l, i) => [l, ...d.series.map((s) => String(s.values[i] ?? 0))]),
  ]
    .map((r) => r.join(","))
    .join("\n");
}

/** "Nice" axis ticks covering [0, max]. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Number(v.toPrecision(10)));
  if (ticks[ticks.length - 1]! < max) ticks.push(Number((ticks[ticks.length - 1]! + step).toPrecision(10)));
  return ticks;
}

const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

/**
 * Accessible SVG chart. Colors come from theme tokens (--ed-chart-1..4),
 * validated for light and dark surfaces; text uses text tokens, never series
 * colors. Identity is never color-alone: legend (≥2 series), direct value
 * labels on small charts, a <title> tooltip per mark, and a data table.
 */
export function renderChart(d: ChartData, width = 560, height = 260): SVGSVGElement {
  const pad = { top: 16, right: 16, bottom: 32, left: 44 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const series = d.series.slice(0, MAX_SERIES);
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1]!;
  const y = (v: number) => pad.top + h - (Math.max(0, v) / top) * h;
  const n = Math.max(1, d.labels.length);
  const band = w / n;

  const titleId = `ed-chart-t-${Math.random().toString(36).slice(2, 8)}`;
  const root = svg("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: "ed-chart__svg",
    role: "img",
    "aria-labelledby": titleId,
  });
  root.append(svg("title", { id: titleId }, `${d.title || "Chart"}: ${d.type} chart of ${series.map((s) => s.name).join(", ")}`));

  // Recessive grid + y-axis labels.
  for (const t of ticks) {
    root.append(svg("line", { x1: pad.left, x2: pad.left + w, y1: y(t), y2: y(t), class: "ed-chart__grid" }));
    root.append(
      svg(
        "text",
        { x: pad.left - 6, y: y(t), class: "ed-chart__tick", "text-anchor": "end", "dominant-baseline": "middle" },
        fmt.format(t),
      ),
    );
  }
  d.labels.forEach((label, i) => {
    root.append(
      svg(
        "text",
        { x: pad.left + band * (i + 0.5), y: pad.top + h + 18, class: "ed-chart__tick", "text-anchor": "middle" },
        label,
      ),
    );
  });

  const showValues = n * series.length <= 12;
  if (d.type === "bar") {
    const gap = 2; // surface gap between adjacent bars
    const groupW = band * 0.7;
    const barW = Math.max(2, (groupW - gap * (series.length - 1)) / series.length);
    series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        const x = pad.left + band * i + (band - groupW) / 2 + si * (barW + gap);
        const yv = y(v);
        const bh = pad.top + h - yv;
        const r = Math.min(4, barW / 2, bh);
        // Rounded data-end (top), square at the baseline.
        const path = `M${x},${pad.top + h} V${yv + r} Q${x},${yv} ${x + r},${yv} H${x + barW - r} Q${x + barW},${yv} ${x + barW},${yv + r} V${pad.top + h} Z`;
        const bar = svg(
          "path",
          { d: path, class: `ed-chart__mark ed-chart--s${si + 1}` },
          svg("title", {}, `${s.name}, ${d.labels[i] ?? ""}: ${fmt.format(v)}`),
        );
        root.append(bar);
        if (showValues)
          root.append(
            svg("text", { x: x + barW / 2, y: yv - 4, class: "ed-chart__value", "text-anchor": "middle" }, fmt.format(v)),
          );
      });
    });
  } else {
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => [pad.left + band * (i + 0.5), y(v)] as const);
      root.append(
        svg("polyline", {
          points: pts.map((p) => p.join(",")).join(" "),
          class: `ed-chart__line ed-chart--s${si + 1}`,
          fill: "none",
        }),
      );
      pts.forEach(([cx, cy], i) => {
        root.append(
          svg(
            "circle",
            { cx, cy, r: 4, class: `ed-chart__dot ed-chart--s${si + 1}` },
            svg("title", {}, `${s.name}, ${d.labels[i] ?? ""}: ${fmt.format(s.values[i] ?? 0)}`),
          ),
        );
      });
      // Direct label at the line end (≤4 series).
      const last = pts[pts.length - 1];
      if (last && series.length > 1)
        root.append(svg("text", { x: last[0] + 6, y: last[1], class: "ed-chart__value", "dominant-baseline": "middle" }, s.name));
    });
  }
  root.append(svg("line", { x1: pad.left, x2: pad.left + w, y1: pad.top + h, y2: pad.top + h, class: "ed-chart__axis" }));
  return root;
}

function renderTable(d: ChartData): HTMLTableElement {
  const table = el("table", { class: "ed-chart__table" });
  table.append(el("caption", { text: d.title || "Chart data" }));
  const head = el(
    "tr",
    {},
    el("th", { scope: "col", text: "" }),
    ...d.series.map((s) => el("th", { scope: "col", text: s.name })),
  );
  table.append(el("thead", {}, head));
  const body = el("tbody");
  d.labels.forEach((l, i) =>
    body.append(
      el("tr", {}, el("th", { scope: "row", text: l }), ...d.series.map((s) => el("td", { text: fmt.format(s.values[i] ?? 0) }))),
    ),
  );
  table.append(body);
  return table;
}

export function chartBlock() {
  return defineBlock<ChartData>({
    name: "chart",
    title: "Chart",
    description: "Bar or line chart from a small table",
    icon: "chart",
    group: "Data",
    keywords: ["graph", "bar", "line", "plot", "data"],
    commands: ["/chart", "/graph"],
    estimatedHeight: 300,
    defaultData: () => ({
      type: "bar",
      title: "Quarterly revenue",
      labels: ["Q1", "Q2", "Q3", "Q4"],
      series: [
        { name: "2025", values: [12, 18, 15, 22] },
        { name: "2026", values: [16, 21, 24, 27] },
      ],
    }),
    validate: (d): d is ChartData => {
      const x = d as Partial<ChartData>;
      return (x.type === "bar" || x.type === "line") && Array.isArray(x.labels) && Array.isArray(x.series);
    },
    serializer: {
      toHTML: (d) => {
        const e = escapeHtml;
        const rows = d.labels
          .map((l, i) => `<tr><th>${e(l)}</th>${d.series.map((s) => `<td>${Number(s.values[i] ?? 0)}</td>`).join("")}</tr>`)
          .join("");
        return `<table><caption>${e(d.title)}</caption><tr><th></th>${d.series.map((s) => `<th>${e(s.name)}</th>`).join("")}</tr>${rows}</table>`;
      },
      toPlainText: (d) => `${d.title}\n${toChartCsv(d)}`,
    },
    render: (ctx) => {
      let data = ctx.data;
      let showTable = false;
      const figure = el("figure", { class: "ed-chart" });
      ctx.container.append(figure);

      const draw = () => {
        figure.replaceChildren();
        figure.append(el("figcaption", { class: "ed-chart__title", text: data.title }));
        if (data.series.length >= 2) {
          const legend = el("ul", { class: "ed-chart__legend", "aria-label": "Legend" });
          data.series
            .slice(0, MAX_SERIES)
            .forEach((s, i) =>
              legend.append(
                el("li", {}, el("span", { class: `ed-chart__swatch ed-chart--s${i + 1}`, "aria-hidden": "true" }), s.name),
              ),
            );
          figure.append(legend);
        }
        figure.append(showTable ? renderTable(data) : renderChart(data));
        const tools = el("div", { class: "ed-blk__tools" });
        const toggle = el("button", {
          type: "button",
          class: "ed-blk__btn",
          "aria-pressed": String(showTable),
          text: showTable ? "Show chart" : "Show table",
        });
        toggle.addEventListener("click", () => {
          showTable = !showTable;
          draw();
        });
        tools.append(toggle);
        if (ctx.editable) {
          const type = el("select", { class: "ed-blk__input", "aria-label": "Chart type" });
          for (const t of ["bar", "line"])
            type.append(el("option", { value: t, text: t === "bar" ? "Bar" : "Line", selected: data.type === t }));
          type.addEventListener("change", () => ctx.update({ type: type.value as ChartData["type"] }));
          const title = isolate(el("input", { class: "ed-blk__input", value: data.title, "aria-label": "Chart title" }));
          title.addEventListener("change", () => ctx.update({ title: title.value }));
          const csv = isolate(
            el("textarea", {
              class: "ed-blk__input ed-chart__csv",
              rows: 4,
              "aria-label": "Chart data as CSV",
              value: toChartCsv(data),
            }),
          );
          const save = debounce(() => ctx.update(parseChartCsv(csv.value)), 500);
          csv.addEventListener("input", save);
          tools.append(type, title);
          figure.append(tools, el("details", {}, el("summary", { text: "Edit data" }), csv));
        } else figure.append(tools);
      };
      draw();
      return {
        update(next) {
          data = next;
          if (figure.contains(document.activeElement) && document.activeElement?.matches("input,textarea")) {
            figure.querySelector("svg, table")?.replaceWith(showTable ? renderTable(data) : renderChart(data));
            return;
          }
          draw();
        },
      };
    },
  });
}
