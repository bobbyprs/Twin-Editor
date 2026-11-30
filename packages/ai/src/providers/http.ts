import { AIProviderError, type FetchLike } from "../types";

export const defaultFetch: FetchLike = (input, init) => fetch(input, init);

export async function postJSON(
  fetchImpl: FetchLike,
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    let detail = "";
    try {
      detail = (await response.text()).slice(0, 500);
    } catch {
      /* ignore */
    }
    throw new AIProviderError(`${provider} request failed (${response.status}): ${detail}`, provider, response.status);
  }
  return response;
}

export function requireBody(response: Response, provider: string): ReadableStream<Uint8Array> {
  if (!response.body) throw new AIProviderError("Streaming response has no body.", provider);
  return response.body;
}

export const isBrowser = typeof window !== "undefined" && typeof document !== "undefined";
