import "@nemotron/core/styles.css";
import "@nemotron/media/styles.css";
import "@nemotron/ai/styles.css";
import "@nemotron/blocks/styles.css";
import "./playground.css";

import { type AIProvider, createAI, ollama } from "@nemotron/ai";
import { blocksPlugin } from "@nemotron/blocks";
import {
  BroadcastChannelProvider,
  type CollaborationSession,
  collaborativeEditorOptions,
  colorForUser,
  createCollaboration,
} from "@nemotron/collaboration";
import { createComments } from "@nemotron/comments";
import { createEditor, createEditorUI, type EditorPlugin } from "@nemotron/core";
import { type ExportFormat, exportAs, exportPlugin } from "@nemotron/export";
import { markdownPlugin } from "@nemotron/markdown";
import { embedHosts, mediaPlugin } from "@nemotron/media";
import { tablesPlugin } from "@nemotron/tables";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const SAMPLE = `# Welcome to the editor

Type **/** anywhere for blocks: headings, tables, callouts, *Mermaid*, Kanban, charts, AI and more. Markdown shortcuts work too — try \`## \`, \`- \`, \`> \` or \`**bold**\`.

> [!TIP]
> Select text and press **Ctrl/⌘ + J** for the AI prompt, or use /rewrite, /summarize, /translate.

## A table with formulas

| Item | Qty | Price | Total |
| --- | --- | --- | --- |
| Apples | 3 | 1.5 | =B2*C2 |
| Pears | 5 | 2 | =B3*C3 |
| **Sum** |  |  | =SUM(D2:D3) |

## Tasks

- [x] Lexical core
- [ ] Your plugin here

\`\`\`mermaid
flowchart LR
  Draft --> Review --> Publish
\`\`\`

\`\`\`ts
const editor = createEditor({ plugins: [markdownPlugin()] });
\`\`\`
`;

/* ---------------- AI: offline demo provider ---------------- */
const demoProvider: AIProvider = {
  id: "demo",
  label: "Demo",
  async *stream(req) {
    const user = req.messages.find((m) => m.role === "user")?.content ?? "";
    const text = /<text>\n([\s\S]*)\n<\/text>/.exec(user)?.[1] ?? user.replace(/^[\s\S]*Task: /, "");
    const task = user.split("\n")[0] ?? "";
    let out = text;
    if (/Summarize/.test(task)) out = `Summary: ${text.split(/(?<=[.!?])\s/)[0] ?? text}`;
    else if (/shorter|half/.test(task))
      out = text
        .split(/\s+/)
        .slice(0, Math.ceil(text.split(/\s+/).length / 2))
        .join(" ");
    else if (/Fix spelling/.test(task)) out = text.replace(/\s+/g, " ").replace(/\bi\b/g, "I").trim();
    else if (/Task: /.test(user))
      out = `(Demo provider) You asked: “${text}”. Connect Ollama or another provider for real output.`;
    else out = `${text} (rewritten by the offline demo provider)`;
    for (const word of out.split(/(\s+)/)) {
      await new Promise((r) => setTimeout(r, 15));
      yield word;
    }
  },
};
let provider: AIProvider = demoProvider;
const ai = createAI({ provider: () => provider, translateTo: "French" });

/* ---------------- Collaboration (opt-in, multi-tab) ---------------- */
const collabOn = new URLSearchParams(location.search).has("collab");
const userName = `Guest ${Math.floor(Math.random() * 900 + 100)}`;
let session: CollaborationSession | null = null;
if (collabOn) {
  session = createCollaboration({
    id: "playground",
    user: { name: userName, color: colorForUser(userName) },
    provider: (doc, room) => new BroadcastChannelProvider(doc, room),
  });
}

/* ---------------- Editor ---------------- */
const comments = createComments({ user: { id: userName, name: userName } });
const plugins: EditorPlugin[] = [
  markdownPlugin(),
  tablesPlugin(),
  mediaPlugin(),
  blocksPlugin({ mermaid: { load: () => import("mermaid") as never } }),
  ai.plugin,
  comments.plugin,
  exportPlugin(),
];
if (session) plugins.push(session.plugin);

const editor = createEditor({
  ...(collabOn ? collaborativeEditorOptions : {}),
  plugins,
  ariaLabel: "Document",
  placeholder: "Type / for commands…",
  theme: "auto",
  security: { allowedEmbedHosts: embedHosts() },
  onError: (e) => console.warn(e.message),
});

createEditorUI(editor, $("#editor"));
if (session) {
  session.connect();
  void session.whenLoaded.then(() => {
    if (editor.export("text").trim() === "") editor.import(SAMPLE, "markdown");
  });
} else {
  editor.import(SAMPLE, "markdown");
}
Object.assign(window, { editor, ai, comments, session });

/* ---------------- Controls ---------------- */
$<HTMLSelectElement>("#theme").addEventListener("change", (e) => {
  const name = (e.target as HTMLSelectElement).value;
  editor.theme.set(name);
  document.documentElement.dataset.theme = name === "auto" ? "" : editor.theme.current();
});
editor.on("themeChange", ({ name }) => (document.documentElement.dataset.theme = name));

$<HTMLSelectElement>("#ai-provider").addEventListener("change", (e) => {
  provider = (e.target as HTMLSelectElement).value === "ollama" ? ollama({ model: "llama3.2" }) : demoProvider;
});

$<HTMLSelectElement>("#export").addEventListener("change", (e) => {
  const select = e.target as HTMLSelectElement;
  if (select.value) exportAs(editor, select.value as ExportFormat, "playground");
  select.value = "";
});

const collabBtn = $<HTMLButtonElement>("#collab");
collabBtn.setAttribute("aria-pressed", String(collabOn));
collabBtn.textContent = collabOn ? "Collaboration on — open another tab" : "Multi-tab collaboration";
collabBtn.addEventListener("click", () => {
  const url = new URL(location.href);
  if (collabOn) url.searchParams.delete("collab");
  else url.searchParams.set("collab", "1");
  location.href = url.toString();
});

/* ---------------- Comments sidebar ---------------- */
const threadsEl = $<HTMLOListElement>("#threads");
const renderThreads = () => {
  threadsEl.replaceChildren();
  const active = new Set(comments.activeThreadIds());
  for (const t of comments.threads()) {
    const li = document.createElement("li");
    li.className = `pg-thread${active.has(t.id) ? " is-active" : ""}${t.resolved ? " is-resolved" : ""}`;
    const quote = document.createElement("button");
    quote.type = "button";
    quote.className = "pg-thread__quote";
    quote.textContent = `“${t.quote}”${t.anchored ? "" : " (text deleted)"}`;
    quote.addEventListener("click", () => comments.focus(t.id));
    li.append(quote);
    for (const c of t.comments) {
      const p = document.createElement("p");
      p.textContent = `${c.author.name}: ${c.body}`;
      li.append(p);
    }
    const resolve = document.createElement("button");
    resolve.type = "button";
    resolve.textContent = t.resolved ? "Reopen" : "Resolve";
    resolve.addEventListener("click", () => comments.resolve(t.id, !t.resolved));
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Delete";
    del.addEventListener("click", () => comments.remove(t.id));
    li.append(resolve, del);
    threadsEl.append(li);
  }
  if (!threadsEl.children.length) {
    const empty = document.createElement("li");
    empty.className = "pg-empty";
    empty.textContent = "No comments yet.";
    threadsEl.append(empty);
  }
};
comments.subscribe(renderThreads);
renderThreads();
const form = $<HTMLFormElement>("#comment-form");
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const body = $<HTMLTextAreaElement>("#comment-body");
  if (comments.addThread(body.value) === null) {
    body.setCustomValidity("Select some text in the document first.");
    body.reportValidity();
    return;
  }
  body.setCustomValidity("");
  body.value = "";
});
comments.onRequest(() => $<HTMLTextAreaElement>("#comment-body").focus());

/* ---------------- Footer stats ---------------- */
const updateStats = () => {
  const text = editor.export("text");
  const words = text.split(/\s+/).filter(Boolean).length;
  $("#stats").textContent = `${words} words · ${text.length} characters · ${editor.blocks.list().length} blocks`;
  const m = editor.metrics();
  $("#perf").textContent = m.commands.samples
    ? `command p95 ${m.commands.p95.toFixed(1)} ms · commit p95 ${m.updates.p95.toFixed(1)} ms`
    : "";
};
let statsTimer = 0;
editor.on("change", () => {
  clearTimeout(statsTimer);
  statsTimer = window.setTimeout(updateStats, 150);
});
updateStats();

if (session) {
  const renderPresence = () => {
    $("#presence").textContent = `${session!.peers().length} online: ${session!
      .peers()
      .map((p) => (p.isLocal ? `${p.name} (you)` : p.name))
      .join(", ")}`;
  };
  session.onPeers(renderPresence);
  renderPresence();
}
