/**
 * Upload adapters decouple the editor from storage. Ship your own for S3
 * presigned URLs, a CMS, IPFS... The editor never assumes a cloud service.
 */
export interface UploadResult {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
}

export interface UploadContext {
  signal?: AbortSignal;
  onProgress?(fraction: number): void;
}

export interface UploadAdapter {
  upload(file: File | Blob, context: UploadContext): Promise<UploadResult>;
}

/**
 * Offline / zero-config adapter: embeds files as data URLs inside the
 * document. Convenient for demos and local-first apps; avoid for large media.
 */
export function dataUrlAdapter(): UploadAdapter {
  return {
    upload: (file, { onProgress }) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
        reader.onerror = () => reject(reader.error ?? new Error("Failed to read file."));
        reader.onload = () => resolve({ url: String(reader.result) });
        reader.readAsDataURL(file);
      }),
  };
}

export interface HttpUploadOptions {
  url: string;
  fieldName?: string;
  headers?: Record<string, string> | (() => Record<string, string>);
  credentials?: RequestCredentials;
  /** Map the server JSON to an UploadResult. Default expects `{ url }`. */
  parse?(json: unknown): UploadResult;
  fetch?: typeof fetch;
}

/** Multipart POST to your own endpoint. */
export function httpUploadAdapter(options: HttpUploadOptions): UploadAdapter {
  const doFetch = options.fetch ?? fetch;
  return {
    async upload(file, { signal, onProgress }) {
      const body = new FormData();
      body.append(options.fieldName ?? "file", file, (file as File).name ?? "upload");
      const headers = typeof options.headers === "function" ? options.headers() : options.headers;
      const res = await doFetch(options.url, {
        method: "POST",
        body,
        credentials: options.credentials ?? "same-origin",
        ...(headers ? { headers } : {}),
        ...(signal ? { signal } : {}),
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status}).`);
      onProgress?.(1);
      const json = (await res.json()) as unknown;
      const result = options.parse ? options.parse(json) : (json as UploadResult);
      if (!result || typeof result.url !== "string") throw new Error("Upload response is missing `url`.");
      return result;
    },
  };
}
