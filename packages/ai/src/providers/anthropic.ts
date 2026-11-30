import { parseSSE } from "../sse";
import { type AIProvider, AIProviderError, type AIRequest, type FetchLike } from "../types";
import { defaultFetch, isBrowser, postJSON, requireBody } from "./http";

export interface AnthropicOptions {
  apiKey: string;
  /** Model id, e.g. "claude-sonnet-5-5". Required: no hidden default. */
  model: string;
  baseUrl?: string;
  /** Messages API requires max_tokens. Default 2048. */
  maxTokens?: number;
  /**
   * Calling the API straight from a browser exposes your key to users.
   * Prefer `proxyProvider` to your own backend. Set true only for local tools.
   */
  dangerouslyAllowBrowser?: boolean;
  fetch?: FetchLike;
}

interface StreamDelta {
  type?: string;
  delta?: { type?: string; text?: string };
  error?: { message?: string };
}

/** Anthropic Messages API (Claude). */
export function anthropic(options: AnthropicOptions): AIProvider {
  const id = "anthropic";
  const fetchImpl = options.fetch ?? defaultFetch;
  const url = `${(options.baseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "")}/v1/messages`;

  if (isBrowser && !options.dangerouslyAllowBrowser) {
    throw new AIProviderError(
      "Refusing to call Anthropic directly from a browser (API key exposure). Use proxyProvider() or set dangerouslyAllowBrowser.",
      id,
    );
  }

  const headers: Record<string, string> = {
    "x-api-key": options.apiKey,
    "anthropic-version": "2023-06-01",
  };
  if (isBrowser) headers["anthropic-dangerous-direct-browser-access"] = "true";

  const body = (req: AIRequest, streaming: boolean) => {
    const system = req.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    return {
      model: req.model ?? options.model,
      max_tokens: req.maxTokens ?? options.maxTokens ?? 2048,
      messages: req.messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content })),
      ...(system ? { system } : {}),
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      stream: streaming,
    };
  };

  return {
    id,
    label: "Anthropic Claude",
    async complete(req) {
      const res = await postJSON(fetchImpl, id, url, headers, body(req, false), req.signal);
      const json = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
      return (json.content ?? [])
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
    },
    async *stream(req) {
      const res = await postJSON(fetchImpl, id, url, headers, body(req, true), req.signal);
      for await (const ev of parseSSE(requireBody(res, id), req.signal)) {
        if (!ev.data) continue;
        const data = JSON.parse(ev.data) as StreamDelta;
        if (data.type === "error") throw new AIProviderError(data.error?.message ?? "Stream error", id);
        if (data.type === "content_block_delta" && data.delta?.type === "text_delta" && data.delta.text) {
          yield data.delta.text;
        }
        if (data.type === "message_stop") return;
      }
    },
  };
}
