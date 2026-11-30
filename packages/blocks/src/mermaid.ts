import { defineBlock, escapeHtml } from "@nemotron/core";
import { debounce, el, isolate, uid } from "./dom";

export interface MermaidData extends Record<string, unknown> {
  source: string;
}

interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<{ svg: string }>;
}

export interface MermaidOptions {
  /** Lazy loader. Default: `import("mermaid")` (optional peer dependency). */
  load?: () => Promise<{ default: MermaidApi } | MermaidApi>;
}

const DEFAULT_SOURCE = "flowchart LR\n  A[Idea] --> B{Review}\n  B -->|yes| C[Ship]\n  B -->|no| A";

/**
 * Mermaid diagrams/flowcharts. The ~1MB mermaid library loads only when the
 * first diagram scrolls into view, with securityLevel "strict" (no HTML
 * labels, no click handlers, output sanitized by mermaid's DOMPurify).
 */
export function mermaidBlock(options: MermaidOptions = {}) {
  let api: Promise<MermaidApi | null> | null = null;
  const load = () => {
    if (!api) {
      const specifier = "mermaid";
      const loader = options.load ?? (() => import(/* @vite-ignore */ specifier) as Promise<{ default: MermaidApi }>);
      api = loader()
        .then((m) => {
          const mermaid = ("default" in m ? m.default : m) as MermaidApi;
          return mermaid;
        })
        .catch(() => null);
    }
    return api;
  };

  return defineBlock<MermaidData>({
    name: "mermaid",
    title: "Mermaid diagram",
    description: "Flowcharts, sequence, Gantt and more from text",
    icon: "diagram",
    group: "Diagrams",
    keywords: ["diagram", "flowchart", "graph", "sequence", "gantt", "uml", "mindmap"],
    commands: ["/mermaid", "/flowchart", "/diagram"],
    estimatedHeight: 260,
    defaultData: () => ({ source: DEFAULT_SOURCE }),
    validate: (d): d is MermaidData => typeof (d as Partial<MermaidData>).source === "string",
    serializer: {
      fence: "mermaid",
      fromMarkdown: (body) => ({ source: body }),
      toMarkdown: (d) => `\`\`\`mermaid\n${d.source}\n\`\`\``,
      toHTML: (d) => `<pre class="mermaid">${escapeHtml(d.source)}</pre>`,
      toPlainText: (d) => d.source,
    },
    render: (ctx) => {
      const id = `ed-mermaid-${uid()}`;
      const preview = el("div", { class: "ed-mermaid__preview", role: "img", "aria-label": "Diagram" });
      const status = el("div", { class: "ed-blk__status", "aria-live": "polite" });
      let source = ctx.data.source;
      let seq = 0;

      const draw = async () => {
        const my = ++seq;
        const mermaid = await load();
        if (my !== seq) return;
        if (!mermaid) {
          preview.replaceChildren(el("pre", { class: "ed-mermaid__fallback", text: source }));
          status.textContent = "Install the `mermaid` package to render diagrams.";
          return;
        }
        try {
          const dark = ctx.editor.theme.list().find((t) => t.name === ctx.editor.theme.current())?.colorScheme === "dark";
          mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "neutral" });
          const { svg } = await mermaid.render(`${id}-${my}`, source);
          if (my !== seq) return;
          preview.innerHTML = svg; // strict mode output
          preview.setAttribute("aria-label", `Diagram: ${source.split("\n")[0] ?? ""}`);
          status.textContent = "";
        } catch (e) {
          status.textContent = `Diagram error: ${(e as Error).message.split("\n")[0]}`;
        }
      };

      ctx.container.classList.add("ed-mermaid");
      if (ctx.editable) {
        const editor = isolate(
          el("textarea", {
            class: "ed-mermaid__source",
            rows: 5,
            spellcheck: "false",
            "aria-label": "Mermaid source",
            value: source,
          }),
        );
        const save = debounce(() => ctx.update({ source: editor.value }), 400);
        editor.addEventListener("input", () => {
          source = editor.value;
          void draw();
          save();
        });
        const details = el("details", { class: "ed-mermaid__editor" }, el("summary", { text: "Edit diagram source" }), editor);
        ctx.container.append(preview, status, details);
      } else {
        ctx.container.append(preview, status);
      }
      void draw();
      const offTheme = ctx.editor.on("themeChange", () => void draw());
      return {
        update(next) {
          if (next.source === source) return;
          source = next.source;
          const ta = ctx.container.querySelector("textarea");
          if (ta && document.activeElement !== ta) ta.value = source;
          void draw();
        },
        destroy: () => {
          seq++;
          offTheme();
        },
      };
    },
  });
}
