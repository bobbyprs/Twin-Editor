/**
 * Provider-agnostic AI contract. Implement `AIProvider` to plug in any model:
 * hosted APIs, a corporate gateway, or a local LLM.
 */
export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIRequest {
  messages: AIMessage[];
  /** Overrides the provider's default model. */
  model?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface AIProvider {
  /** Stable id, e.g. "openai", "ollama", "acme-gateway". */
  readonly id: string;
  readonly label?: string;
  /** Full completion. Providers with only `stream` get this for free via `complete()`. */
  complete?(request: AIRequest): Promise<string>;
  /** Token stream. Yields text deltas. */
  stream?(request: AIRequest): AsyncIterable<string>;
}

export class AIProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}

/** Normalised helpers so callers never care which method a provider implements. */
export async function complete(provider: AIProvider, request: AIRequest): Promise<string> {
  if (provider.complete) return provider.complete(request);
  let out = "";
  for await (const delta of stream(provider, request)) out += delta;
  return out;
}

export async function* stream(provider: AIProvider, request: AIRequest): AsyncIterable<string> {
  if (provider.stream) {
    yield* provider.stream(request);
    return;
  }
  if (!provider.complete) throw new AIProviderError("Provider implements neither complete() nor stream().", provider.id);
  yield await provider.complete(request);
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;
