/**
 * URL policy. Applied to every href/src that enters the document:
 * paste, import, link insertion, block data, and HTML export.
 */
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;
// Characters browsers ignore or substitute inside URL schemes: C0/C1 controls,
// zero-width chars, BOM, U+2028/9 and U+FFFD (what the HTML parser turns NUL
// into). Built from code points so the source never holds raw separators.
const cp = (n: number) => String.fromCharCode(n);
const CONTROL_CHARS = new RegExp(
  `[${cp(0)}-${cp(0x1f)}${cp(0x7f)}-${cp(0x9f)}${cp(0x200b)}-${cp(0x200d)}${cp(0x2028)}${cp(0x2029)}${cp(0xfeff)}${cp(0xfffd)}]`,
  "g",
);

export interface UrlPolicy {
  /** Allow `data:image/*;base64` (never SVG). Default false. */
  allowDataImages?: boolean;
  /** Extra protocols, e.g. ["ftp:"]. */
  extraProtocols?: string[];
}

/** Returns a safe URL, or `null` if the URL must be dropped. */
export function sanitizeUrl(input: unknown, policy: UrlPolicy = {}): string | null {
  if (typeof input !== "string") return null;
  const url = input.replace(CONTROL_CHARS, "").trim();
  if (url === "") return null;

  // Fragments, absolute paths, dot-relative paths and query-only URLs are safe.
  if (/^(#|\/(?!\/)|\.\.?\/|\?)/.test(url)) return url;

  if (/^data:/i.test(url)) {
    return policy.allowDataImages && SAFE_DATA_IMAGE.test(url) ? url : null;
  }

  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  if (!schemeMatch) {
    // Protocol-relative URLs are upgraded to https; bare paths are kept.
    return url.startsWith("//") ? `https:${url}` : url;
  }

  const protocol = `${schemeMatch[1]!.toLowerCase()}:`;
  if (SAFE_PROTOCOLS.has(protocol) || policy.extraProtocols?.includes(protocol)) {
    return url;
  }
  return null;
}

/** Hostname allowlist check for embeds (iframes). https only. */
export function isAllowedEmbedHost(src: string, allowedHosts: readonly string[]): boolean {
  try {
    const { protocol, hostname } = new URL(src);
    if (protocol !== "https:") return false;
    return allowedHosts.some((h) => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}
