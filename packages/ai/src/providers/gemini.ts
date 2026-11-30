import { parseSSE } from "../sse";
import type { AIProvider, AIRequest, FetchLike } from "../types";
import { defaultFetch, postJSON, requireBody } from "./http";

export interface GeminiOptions {
  apiKey: string;
  /** e.g. "gemini-2.5-flash". Required. */
  model: string;
  baseUrl?: string;
  fetch?: FetchLike;
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}

const textOf = (r: GeminiResponse) => (r.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");

/** Google Gemini (Generative Language API). */
export function gemini(options: GeminiOptions): AIProvider {
  const id = "gemini";
  const fetchImpl = options.fetch ?? defaultFetch;
  const base = (options.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
  const headers = { "x-goog-api-key": options.apiKey };

  const body = (req: AIRequest) => {
    const system = req.messages.filter((m) => m.role === "system").map((m) => ({ text: m.content }));
    return {
      contents: req.messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      ...(system.length ? { systemInstruction: { parts: system } } : {}),
      generationConfig: {
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(req.maxTokens !== undefined ? { maxOutputTokens: req.maxTokens } : {}),
      },
    };
  };
  const model = (req: AIRequest) => encodeURIComponent(req.model ?? options.model);

  return {
    id,
    label: "Google Gemini",
    async complete(req) {
      const res = await postJSON(fetchImpl, id, `${base}/models/${model(req)}:generateContent`, headers, body(req), req.signal);
      return textOf((await res.json()) as GeminiResponse);
    },
    async *stream(req) {
      const url = `${base}/models/${model(req)}:streamGenerateContent?alt=sse`;
      const res = await postJSON(fetchImpl, id, url, headers, body(req), req.signal);
      for await (const ev of parseSSE(requireBody(res, id), req.signal)) {
        if (!ev.data) continue;
        const text = textOf(JSON.parse(ev.data) as GeminiResponse);
        if (text) yield text;
      }
    },
  };
}
