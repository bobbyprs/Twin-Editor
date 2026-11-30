/**
 * File validation and client-side image processing.
 */

export type MediaKind = "image" | "video" | "audio";

const SIGNATURES: Array<{ mime: string; kind: MediaKind; test: (b: Uint8Array) => boolean }> = [
  { mime: "image/png", kind: "image", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: "image/jpeg", kind: "image", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/gif", kind: "image", test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
  {
    mime: "image/webp",
    kind: "image",
    test: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP",
  },
  { mime: "image/avif", kind: "image", test: (b) => ascii(b, 4, 8) === "ftyp" && /avi[fs]/.test(ascii(b, 8, 12)) },
  { mime: "video/mp4", kind: "video", test: (b) => ascii(b, 4, 8) === "ftyp" && !/avi[fs]/.test(ascii(b, 8, 12)) },
  { mime: "video/webm", kind: "video", test: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  {
    mime: "audio/mpeg",
    kind: "audio",
    test: (b) => ascii(b, 0, 3) === "ID3" || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0),
  },
  { mime: "audio/ogg", kind: "audio", test: (b) => ascii(b, 0, 4) === "OggS" },
  { mime: "audio/wav", kind: "audio", test: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WAVE" },
];

function ascii(b: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...b.subarray(start, end));
}

/**
 * Identify a file from its magic bytes, ignoring the declared MIME type and
 * extension. SVG and HTML are never recognised, so a renamed `evil.svg.png`
 * is rejected.
 */
export function sniffMedia(bytes: Uint8Array): { mime: string; kind: MediaKind } | null {
  for (const s of SIGNATURES) if (s.test(bytes)) return { mime: s.mime, kind: s.kind };
  return null;
}

export interface FilePolicy {
  /** Bytes. Default 25 MB. */
  maxSize?: number;
  kinds?: MediaKind[];
}

export async function validateFile(
  file: Blob,
  policy: FilePolicy = {},
): Promise<{ ok: true; mime: string; kind: MediaKind } | { ok: false; reason: string }> {
  const max = policy.maxSize ?? 25 * 1024 * 1024;
  if (file.size > max) return { ok: false, reason: `File is larger than ${Math.round(max / 1024 / 1024)} MB.` };
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const sniffed = sniffMedia(head);
  if (!sniffed) return { ok: false, reason: "Unsupported or unrecognised file type." };
  if (policy.kinds && !policy.kinds.includes(sniffed.kind))
    return { ok: false, reason: `${sniffed.kind} files are not allowed here.` };
  return { ok: true, ...sniffed };
}

/* ------------------------------------------------------------------ */
/* Geometry (pure, testable)                                           */
/* ------------------------------------------------------------------ */

export interface Size {
  width: number;
  height: number;
}

/** Scale to fit inside a box, never upscaling. */
export function fitWithin(size: Size, max: Partial<Size>): Size {
  const scale = Math.min(1, (max.width ?? Infinity) / size.width, (max.height ?? Infinity) / size.height);
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

export function rotatedSize(size: Size, degrees: number): Size {
  const quarter = (((Math.round(degrees / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  return quarter % 2 ? { width: size.height, height: size.width } : size;
}

/** Crop rectangle in fractions (0..1) of the source. */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function normalizeCrop(crop: CropRect | null | undefined): CropRect | null {
  if (!crop) return null;
  const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  const x = clamp(crop.x);
  const y = clamp(crop.y);
  const width = Math.min(1 - x, clamp(crop.width));
  const height = Math.min(1 - y, clamp(crop.height));
  if (width <= 0 || height <= 0) return null;
  if (x === 0 && y === 0 && width === 1 && height === 1) return null;
  return { x, y, width, height };
}

export interface ProcessOptions {
  maxWidth?: number;
  maxHeight?: number;
  /** Output type. Default: keep PNG/GIF as PNG (lossless), else WebP. */
  type?: "image/webp" | "image/jpeg" | "image/png";
  quality?: number;
  rotate?: number;
  crop?: CropRect;
}

/**
 * Resize / rotate / crop / re-encode in the browser. Re-encoding also strips
 * EXIF metadata (GPS location etc.), which is a privacy win.
 * Returns the original blob if nothing would change or canvas is unavailable.
 */
export async function processImage(file: Blob, options: ProcessOptions = {}): Promise<Blob> {
  if (typeof createImageBitmap === "undefined" || typeof document === "undefined") return file;
  const bitmap = await createImageBitmap(file);
  try {
    const crop = normalizeCrop(options.crop) ?? { x: 0, y: 0, width: 1, height: 1 };
    const src = {
      x: Math.round(crop.x * bitmap.width),
      y: Math.round(crop.y * bitmap.height),
      width: Math.round(crop.width * bitmap.width),
      height: Math.round(crop.height * bitmap.height),
    };
    const rotation = (((options.rotate ?? 0) % 360) + 360) % 360;
    const fitted = fitWithin(rotatedSize(src, rotation), {
      ...(options.maxWidth ? { width: options.maxWidth } : {}),
      ...(options.maxHeight ? { height: options.maxHeight } : {}),
    });
    const canvas = document.createElement("canvas");
    canvas.width = fitted.width;
    canvas.height = fitted.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.translate(fitted.width / 2, fitted.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    const drawn = rotatedSize(fitted, rotation);
    ctx.drawImage(bitmap, src.x, src.y, src.width, src.height, -drawn.width / 2, -drawn.height / 2, drawn.width, drawn.height);
    const lossless = file.type === "image/png" || file.type === "image/gif";
    const type = options.type ?? (lossless ? "image/png" : "image/webp");
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, options.quality ?? 0.85));
    return blob && blob.size < file.size * 1.05 ? blob : file;
  } finally {
    bitmap.close();
  }
}

export function readImageSize(src: string): Promise<Size | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve(null);
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
