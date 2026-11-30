export interface SSEEvent {
  event: string;
  data: string;
}

/**
 * Minimal, spec-compliant Server-Sent Events parser over a fetch body.
 * Handles CRLF/LF, multi-line `data:`, comments, and chunk boundaries
 * that split lines or multi-byte characters.
 */
export async function* parseSSE(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncIterable<SSEEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "message";
  let data: string[] = [];

  const flush = (): SSEEvent | null => {
    if (data.length === 0) {
      event = "message";
      return null;
    }
    const out = { event, data: data.join("\n") };
    event = "message";
    data = [];
    return out;
  };

  try {
    while (true) {
      if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let nl = buffer.search(/\r\n|\r|\n/);
      while (nl >= 0) {
        const line = buffer.slice(0, nl);
        const sepLen = buffer.startsWith("\r\n", nl) ? 2 : 1;
        buffer = buffer.slice(nl + sepLen);
        if (line === "") {
          const ev = flush();
          if (ev) yield ev;
        } else if (!line.startsWith(":")) {
          const colon = line.indexOf(":");
          const field = colon < 0 ? line : line.slice(0, colon);
          let value = colon < 0 ? "" : line.slice(colon + 1);
          if (value.startsWith(" ")) value = value.slice(1);
          if (field === "data") data.push(value);
          else if (field === "event") event = value;
        }
        nl = buffer.search(/\r\n|\r|\n/);
      }
      if (done) {
        if (buffer) data.push(...(buffer.startsWith("data:") ? [buffer.slice(5).trimStart()] : []));
        const ev = flush();
        if (ev) yield ev;
        return;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
