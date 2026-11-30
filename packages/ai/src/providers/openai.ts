import { parseSSE } from "../sse";
import type { AIProvider, AIRequest, FetchLike } from "../types";
import { defaultFetch, postJSON, requireBody } from "./http";

export interface OpenAICompatibleOptions {
  id?: string;
  label?: string;
  /** e.g. "https://api.openai.com/v1", "http://localhost:11434/v1" (Ollama). */
  baseUrl: string;
  model: string;
  apiKey?: string;
  headers?: Record<string, string>;
  /** Extra query string (Azure needs api-version). */
  query?: Record<string, string>;
  /** Path appended to baseUrl. Default "/chat/completions". */
  path?: string;
  /** Azure uses an `api-key` header instead of a bearer token. */
  authHeader?: "bearer" | "api-key";
  fetch?: FetchLike;
}

interface ChatChunk {
  choices?: Array<{ delta?: { content?: string | null }; message?: { content?: string | null } }>;
}

/**
 * Any OpenAI-compatible Chat Completions endpoint: OpenAI, Azure OpenAI,
 * Ollama, LM Studio, vLLM, llama.cpp server, LocalAI, OpenRouter, Groq...
 */
export function openAICompatible(options: OpenAICompatibleOptions): AIProvider {
  const id = options.id ?? "openai-compatible";
  const fetchImpl = options.fetch ?? defaultFetch;
  const qs = options.query ? `?${new URLSearchParams(options.query).toString()}` : "";
  const url = `${options.baseUrl.replace(/\/+$/, "")}${options.path ?? "/chat/completions"}${qs}`;
  const headers: Record<string, string> = { ...options.headers };
  if (options.apiKey) {
    if (options.authHeader === "api-key") headers["api-key"] = options.apiKey;
    else headers.authorization = `Bearer ${options.apiKey}`;
  }

  const body = (req: AIRequest, streaming: boolean) => ({
    model: req.model ?? options.model,
    messages: req.messages,
    stream: streaming,
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
  });

  return {
    id,
    label: options.label ?? id,
    async complete(req) {
      const res = await postJSON(fetchImpl, id, url, headers, body(req, false), req.signal);
      const json = (await res.json()) as ChatChunk;
      return json.choices?.[0]?.message?.content ?? "";
    },
    async *stream(req) {
      const res = await postJSON(fetchImpl, id, url, headers, body(req, true), req.signal);
      for await (const ev of parseSSE(requireBody(res, id), req.signal)) {
        if (ev.data === "[DONE]") return;
        const chunk = JSON.parse(ev.data) as ChatChunk;
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      }
    },
  };
}

export const openai = (o: { apiKey: string; model: string; baseUrl?: string; fetch?: FetchLike }) =>
  openAICompatible({ id: "openai", label: "OpenAI", baseUrl: o.baseUrl ?? "https://api.openai.com/v1", ...o });

export const azureOpenAI = (o: {
  /** https://<resource>.openai.azure.com */
  endpoint: string;
  deployment: string;
  apiKey: string;
  apiVersion?: string;
  fetch?: FetchLike;
}) =>
  openAICompatible({
    id: "azure-openai",
    label: "Azure OpenAI",
    baseUrl: `${o.endpoint.replace(/\/+$/, "")}/openai/deployments/${encodeURIComponent(o.deployment)}`,
    model: o.deployment,
    apiKey: o.apiKey,
    authHeader: "api-key",
    query: { "api-version": o.apiVersion ?? "2024-10-21" },
    ...(o.fetch ? { fetch: o.fetch } : {}),
  });

/** Ollama's OpenAI-compatible endpoint. Fully local; no key. */
export const ollama = (o: { model: string; baseUrl?: string; fetch?: FetchLike }) =>
  openAICompatible({ id: "ollama", label: "Ollama", baseUrl: o.baseUrl ?? "http://localhost:11434/v1", ...o });

/** LM Studio local server. */
export const lmStudio = (o: { model: string; baseUrl?: string; fetch?: FetchLike }) =>
  openAICompatible({ id: "lm-studio", label: "LM Studio", baseUrl: o.baseUrl ?? "http://localhost:1234/v1", ...o });
