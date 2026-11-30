import { parseSSE } from "../sse";
import type { AIProvider, FetchLike } from "../types";
import { defaultFetch, postJSON, requireBody } from "./http";

export interface ProxyOptions {
  /** Your backend endpoint. It holds provider keys; the browser never does. */
  url: string;
  id?: string;
  headers?: Record<string, string> | (() => Record<string, string>);
  /** Send cookies (same-site session auth). Default "same-origin". */
  credentials?: RequestCredentials;
  fetch?: FetchLike;
}

/**
 * Recommended production setup: browser → your server → any provider.
 *
 * Wire protocol (documented in docs/07-ai.md):
 *   POST { messages, model?, temperature?, maxTokens?, stream: boolean }
 *   - stream=false → 200 application/json { text: string }
 *   - stream=true  → 200 text/event-stream, `data: {"delta":"..."}` …, `data: [DONE]`
 */
export function proxyProvider(options: ProxyOptions): AIProvider {
  const id = options.id ?? "proxy";
  const base = options.fetch ?? defaultFetch;
  const fetchImpl: FetchLike = (input, init) => base(input, { ...init, credentials: options.credentials ?? "same-origin" });
  const headers = () => (typeof options.headers === "function" ? options.headers() : (options.headers ?? {}));

  return {
    id,
    label: "Self-hosted",
    async complete(req) {
      const { signal, ...rest } = req;
      const res = await postJSON(fetchImpl, id, options.url, headers(), { ...rest, stream: false }, signal);
      return ((await res.json()) as { text?: string }).text ?? "";
    },
    async *stream(req) {
      const { signal, ...rest } = req;
      const res = await postJSON(fetchImpl, id, options.url, headers(), { ...rest, stream: true }, signal);
      for await (const ev of parseSSE(requireBody(res, id), signal)) {
        if (ev.data === "[DONE]") return;
        const { delta } = JSON.parse(ev.data) as { delta?: string };
        if (delta) yield delta;
      }
    },
  };
}
