/**
 * Embed providers. Only URLs matched by a provider become iframes, and the
 * iframe `src` is always *constructed* from extracted ids, never copied from
 * user input, so arbitrary origins cannot be framed.
 */
export interface EmbedProvider {
  name: string;
  /** Hosts the generated iframe src may point to (feed into security.allowedEmbedHosts). */
  hosts: string[];
  match(url: URL): { embedUrl: string; title?: string; aspectRatio?: string } | null;
}

export interface EmbedInfo {
  provider: string;
  embedUrl: string;
  title: string;
  aspectRatio: string;
}

const id = (s: string | null | undefined, re = /^[\w-]{1,64}$/) => (s && re.test(s) ? s : null);

function seconds(t: string | null): number | null {
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
}

export const youtube: EmbedProvider = {
  name: "youtube",
  hosts: ["youtube-nocookie.com"],
  match(url) {
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    let videoId: string | null = null;
    if (host === "youtu.be") videoId = id(url.pathname.slice(1));
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (url.pathname === "/watch") videoId = id(url.searchParams.get("v"));
      else {
        const m = /^\/(?:embed|shorts|live|v)\/([\w-]+)/.exec(url.pathname);
        videoId = id(m?.[1]);
      }
    }
    if (!videoId) return null;
    const start = seconds(url.searchParams.get("t") ?? url.searchParams.get("start"));
    return {
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}${start ? `?start=${start}` : ""}`,
      title: "YouTube video",
    };
  },
};

export const vimeo: EmbedProvider = {
  name: "vimeo",
  hosts: ["player.vimeo.com"],
  match(url) {
    const host = url.hostname.replace(/^www\./, "");
    if (host !== "vimeo.com" && host !== "player.vimeo.com") return null;
    const m = /\/(?:video\/)?(\d{1,12})(?:\/([\da-f]{6,20}))?/.exec(url.pathname);
    if (!m) return null;
    const hash = m[2] ? `?h=${m[2]}` : "";
    return { embedUrl: `https://player.vimeo.com/video/${m[1]}${hash}`, title: "Vimeo video" };
  },
};

export const loom: EmbedProvider = {
  name: "loom",
  hosts: ["loom.com"],
  match(url) {
    if (url.hostname.replace(/^www\./, "") !== "loom.com") return null;
    const m = /^\/(?:share|embed)\/([\da-f]{16,64})/.exec(url.pathname);
    return m ? { embedUrl: `https://www.loom.com/embed/${m[1]}`, title: "Loom video" } : null;
  },
};

export const codepen: EmbedProvider = {
  name: "codepen",
  hosts: ["codepen.io"],
  match(url) {
    if (url.hostname.replace(/^www\./, "") !== "codepen.io") return null;
    const m = /^\/([\w-]{1,64})\/(?:pen|embed)\/([\w-]{1,32})/.exec(url.pathname);
    return m
      ? { embedUrl: `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`, title: "CodePen", aspectRatio: "4 / 3" }
      : null;
  },
};

export const figma: EmbedProvider = {
  name: "figma",
  hosts: ["embed.figma.com"],
  match(url) {
    if (url.hostname.replace(/^www\./, "") !== "figma.com") return null;
    if (!/^\/(file|design|proto|board)\/[\w-]+/.test(url.pathname)) return null;
    return {
      embedUrl: `https://embed.figma.com${url.pathname}?embed-host=editor`,
      title: "Figma design",
      aspectRatio: "4 / 3",
    };
  },
};

export const DEFAULT_EMBED_PROVIDERS: EmbedProvider[] = [youtube, vimeo, loom, codepen, figma];

export function embedHosts(providers: readonly EmbedProvider[] = DEFAULT_EMBED_PROVIDERS): string[] {
  return [...new Set(providers.flatMap((p) => p.hosts))];
}

export function parseEmbed(input: string, providers: readonly EmbedProvider[] = DEFAULT_EMBED_PROVIDERS): EmbedInfo | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  for (const p of providers) {
    const hit = p.match(url);
    if (hit)
      return { provider: p.name, embedUrl: hit.embedUrl, title: hit.title ?? p.name, aspectRatio: hit.aspectRatio ?? "16 / 9" };
  }
  return null;
}
