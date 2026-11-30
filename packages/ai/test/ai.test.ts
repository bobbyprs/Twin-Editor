import { createEditor, type EditorInstance } from "@nemotron/core";
import { $getRoot } from "lexical";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AIProvider,
  anthropic,
  azureOpenAI,
  complete,
  createAI,
  gemini,
  ollama,
  openAICompatible,
  parseSSE,
  proxyProvider,
} from "../src";

const encoder = new TextEncoder();
function sseResponse(chunks: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

describe("parseSSE", () => {
  it("handles split chunks, CRLF, comments, multi-line data and events", async () => {
    const res = sseResponse([": comment\r\nevent: a\r\nda", "ta: hel", "lo\r\ndata: world\r\n\r\n", "data: x\n\n"]);
    const events = [];
    for await (const e of parseSSE(res.body!)) events.push(e);
    expect(events).toEqual([
      { event: "a", data: "hello\nworld" },
      { event: "message", data: "x" },
    ]);
  });
});

describe("providers", () => {
  it("OpenAI-compatible: builds the request and streams deltas", async () => {
    const fetch = vi.fn(async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
        "data: [DONE]\n\n",
      ]),
    );
    const p = openAICompatible({ baseUrl: "https://api.example.com/v1/", model: "m1", apiKey: "k", fetch });
    let out = "";
    for await (const d of p.stream!({ messages: [{ role: "user", content: "hi" }], temperature: 0.2 })) out += d;
    expect(out).toBe("Hello");
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer k");
    expect(JSON.parse(init.body as string)).toMatchObject({ model: "m1", stream: true, temperature: 0.2 });
  });

  it("Azure: deployment URL, api-version and api-key header", async () => {
    const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content: "ok" } }] }));
    const p = azureOpenAI({ endpoint: "https://r.openai.azure.com", deployment: "gpt", apiKey: "k", fetch });
    expect(await p.complete!({ messages: [] })).toBe("ok");
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe("https://r.openai.azure.com/openai/deployments/gpt/chat/completions?api-version=2024-10-21");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("k");
  });

  it("Ollama: local default endpoint, no auth", async () => {
    const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content: "local" } }] }));
    expect(await ollama({ model: "llama3.2", fetch }).complete!({ messages: [] })).toBe("local");
    expect((fetch.mock.calls[0]! as unknown as [string])[0]).toBe("http://localhost:11434/v1/chat/completions");
  });

  it("Anthropic: system prompt hoisted, text deltas streamed", async () => {
    const fetch = vi.fn(async () =>
      sseResponse([
        'event: message_start\ndata: {"type":"message_start"}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":" there"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n',
      ]),
    );
    const p = anthropic({ apiKey: "k", model: "claude-sonnet-5-5", fetch, dangerouslyAllowBrowser: true });
    let out = "";
    for await (const d of p.stream!({
      messages: [
        { role: "system", content: "be brief" },
        { role: "user", content: "hello" },
      ],
    }))
      out += d;
    expect(out).toBe("Hi there");
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("k");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(init.body as string);
    expect(body.system).toBe("be brief");
    expect(body.messages).toEqual([{ role: "user", content: "hello" }]);
    expect(body.max_tokens).toBe(2048);
  });

  it("Anthropic: refuses direct browser use unless opted in", () => {
    expect(() => anthropic({ apiKey: "k", model: "m" })).toThrow(/proxyProvider/);
  });

  it("Gemini: maps roles and system instruction", async () => {
    const fetch = vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text: "g" }] } }] }));
    const p = gemini({ apiKey: "k", model: "gemini-2.5-flash", fetch });
    expect(
      await p.complete!({
        messages: [
          { role: "system", content: "s" },
          { role: "assistant", content: "a" },
          { role: "user", content: "u" },
        ],
      }),
    ).toBe("g");
    const body = JSON.parse((fetch.mock.calls[0]! as unknown as [string, RequestInit])[1].body as string);
    expect(body.systemInstruction).toEqual({ parts: [{ text: "s" }] });
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(["model", "user"]);
  });

  it("Proxy: forwards without keys and streams", async () => {
    const fetch = vi.fn(async () => sseResponse(['data: {"delta":"a"}\n\n', 'data: {"delta":"b"}\n\n', "data: [DONE]\n\n"]));
    const p = proxyProvider({ url: "/api/ai", fetch });
    let out = "";
    for await (const d of p.stream!({ messages: [] })) out += d;
    expect(out).toBe("ab");
    expect((fetch.mock.calls[0]! as unknown as [string, RequestInit])[1].credentials).toBe("same-origin");
  });

  it("surfaces HTTP errors with status", async () => {
    const fetch = vi.fn(async () => new Response("nope", { status: 401 }));
    await expect(openAICompatible({ baseUrl: "https://x", model: "m", fetch }).complete!({ messages: [] })).rejects.toMatchObject(
      {
        status: 401,
      },
    );
  });

  it("complete() works for stream-only custom providers", async () => {
    const custom: AIProvider = {
      id: "custom",
      async *stream() {
        yield "a";
        yield "b";
      },
    };
    expect(await complete(custom, { messages: [] })).toBe("ab");
  });
});

describe("AI plugin", () => {
  let editor: EditorInstance;
  afterEach(() => editor?.destroy());

  const echo = (transform: (s: string) => string): AIProvider => ({
    id: "echo",
    async complete(req) {
      const user = req.messages.find((m) => m.role === "user")!.content;
      const text = /<text>\n([\s\S]*)\n<\/text>/.exec(user)?.[1] ?? "";
      return transform(text);
    },
  });

  it("registers commands, slash commands and the /ai block", () => {
    const ai = createAI({ provider: echo((s) => s) });
    editor = createEditor({ plugins: [ai.plugin] });
    const slash = editor.registry.slashCommands().flatMap((s) => s.triggers);
    for (const t of ["rewrite", "summarize", "improve", "expand", "shorten", "explain", "fixgrammar", "translate", "ai"]) {
      expect(slash).toContain(t);
    }
    expect(editor.registry.blocks().some((b) => b.name === "ai-prompt")).toBe(true);
  });

  it("replaces the current block with the result", async () => {
    const ai = createAI({ provider: echo((s) => s.toUpperCase()) });
    editor = createEditor({ plugins: [ai.plugin], initialContent: "hello world", initialFormat: "text" });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    await ai.run("rewrite");
    expect(editor.export("text")).toBe("HELLO WORLD");
    expect(ai.getStatus().state).toBe("done");
  });

  it("inserts summaries below instead of replacing", async () => {
    const ai = createAI({ provider: echo(() => "Short summary.") });
    editor = createEditor({ plugins: [ai.plugin], initialContent: "A long paragraph.", initialFormat: "text" });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    await ai.run("summarize");
    expect(editor.export("text")).toBe("A long paragraph.\nShort summary.");
  });

  it("never clobbers text edited while the request was in flight", async () => {
    let release!: (v: string) => void;
    const slow: AIProvider = { id: "slow", complete: () => new Promise((r) => (release = r)) };
    const ai = createAI({ provider: slow });
    editor = createEditor({ plugins: [ai.plugin], initialContent: "original", initialFormat: "text" });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    const pending = ai.run("rewrite");
    await Promise.resolve();
    editor.import("user kept typing", "text");
    release("AI OUTPUT");
    await pending;
    expect(editor.export("text")).toContain("user kept typing");
    expect(editor.export("text")).toContain("AI OUTPUT");
  });

  it("lets beforeRequest redact or cancel", async () => {
    const seen: string[] = [];
    const provider: AIProvider = {
      id: "spy",
      async complete(req) {
        seen.push(req.messages[1]!.content);
        return "ok";
      },
    };
    const ai = createAI({
      provider,
      beforeRequest: (req) => ({
        ...req,
        messages: req.messages.map((m) => ({ ...m, content: m.content.replace(/\S+@\S+/g, "[email]") })),
      }),
    });
    editor = createEditor({ plugins: [ai.plugin], initialContent: "mail me at a@b.co", initialFormat: "text" });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    await ai.run("rewrite");
    expect(seen[0]).toContain("[email]");
    expect(seen[0]).not.toContain("a@b.co");
  });
});
