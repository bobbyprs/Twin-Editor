import { type BlockRenderContext, defineBlock, escapeHtml, sanitizeUrl } from "@nemotron/core";
import { DEFAULT_EMBED_PROVIDERS, type EmbedProvider, parseEmbed } from "./embeds";
import { type CropRect, normalizeCrop } from "./files";

export interface ImageData extends Record<string, unknown> {
  src: string;
  alt: string;
  caption: string;
  /** Display width in px; null = natural/responsive. */
  width: number | null;
  align: "left" | "center" | "right" | "wide";
  rotation: 0 | 90 | 180 | 270;
  crop: CropRect | null;
  status?: "uploading" | "error";
  error?: string;
}

export interface VideoData extends Record<string, unknown> {
  /** Original URL the user supplied (page URL for embeds, file URL otherwise). */
  url: string;
  /** Present for provider embeds; constructed by the provider, never user input. */
  embedUrl: string | null;
  provider: string | null;
  title: string;
  aspectRatio: string;
  caption: string;
  status?: "uploading" | "error";
}

export interface AudioData extends Record<string, unknown> {
  src: string;
  title: string;
}

export interface MediaBlockHooks {
  /** Open a file picker and upload into this block. */
  pickAndUpload(ctx: BlockRenderContext<ImageData> | BlockRenderContext<VideoData>, accept: string): void;
  embedProviders: EmbedProvider[];
}

const safeSrc = (src: string) => sanitizeUrl(src, { allowDataImages: true });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Node[]) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function button(label: string, onClick: () => void, title = label) {
  const b = el("button", { type: "button", textContent: label, title, className: "ed-media__btn" });
  b.setAttribute("aria-label", title);
  b.addEventListener("click", onClick);
  return b;
}

/** Inputs inside blocks must not trigger editor shortcuts. */
function isolate(input: HTMLElement) {
  input.addEventListener("keydown", (e) => e.stopPropagation());
  input.addEventListener("paste", (e) => e.stopPropagation());
}

function emptyState(
  label: string,
  onUpload: (() => void) | null,
  onUrl: (url: string) => void,
  placeholder: string,
): HTMLElement {
  const wrap = el("div", { className: "ed-media__empty" });
  const input = el("input", { type: "url", placeholder, className: "ed-media__url" });
  input.setAttribute("aria-label", `${label} URL`);
  isolate(input);
  const submit = () => input.value.trim() && onUrl(input.value.trim());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  });
  if (onUpload) wrap.append(button(`Upload ${label.toLowerCase()}`, onUpload));
  wrap.append(input, button("Embed", submit, `Embed ${label.toLowerCase()} from URL`));
  return wrap;
}

/* ------------------------------------------------------------------ */
/* Image                                                               */
/* ------------------------------------------------------------------ */

export function createImageBlock(hooks: MediaBlockHooks) {
  return defineBlock<ImageData>({
    name: "image",
    title: "Image",
    description: "Upload or embed an image",
    icon: "image",
    group: "Media",
    keywords: ["picture", "photo", "img"],
    commands: ["/image"],
    estimatedHeight: 240,
    defaultData: () => ({ src: "", alt: "", caption: "", width: null, align: "center", rotation: 0, crop: null }),
    validate: (d): d is ImageData => {
      const x = d as Partial<ImageData>;
      return typeof x.src === "string" && typeof x.alt === "string" && (x.src === "" || safeSrc(x.src) !== null);
    },
    serializer: {
      toHTML: (d) => {
        const src = safeSrc(d.src);
        if (!src) return "";
        const width = d.width ? ` width="${Math.round(d.width)}"` : "";
        const caption = d.caption ? `<figcaption>${escapeHtml(d.caption)}</figcaption>` : "";
        return `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(d.alt)}"${width} loading="lazy">${caption}</figure>`;
      },
      toMarkdown: (d) => {
        const src = safeSrc(d.src);
        if (!src) return "";
        const alt = d.alt.replace(/[[\]]/g, "");
        return d.caption ? `![${alt}](${src} "${d.caption.replace(/"/g, "'")}")` : `![${alt}](${src})`;
      },
      toPlainText: (d) => d.caption || d.alt,
    },
    render: (ctx) => {
      const { container } = ctx;
      container.classList.add("ed-image");
      let data = ctx.data;

      const draw = () => {
        container.replaceChildren();
        container.dataset.align = data.align;
        if (data.status === "uploading") {
          container.append(el("div", { className: "ed-media__status", textContent: "Uploading…" }));
          container.setAttribute("aria-busy", "true");
          return;
        }
        container.removeAttribute("aria-busy");
        if (data.status === "error") {
          const msg = el("div", { className: "ed-media__status", textContent: data.error ?? "Upload failed." });
          msg.setAttribute("role", "alert");
          container.append(msg);
        }
        const src = data.src ? safeSrc(data.src) : null;
        if (!src) {
          if (ctx.editable) {
            container.append(
              emptyState(
                "Image",
                () => hooks.pickAndUpload(ctx, "image/*"),
                (url) => (safeSrc(url) ? ctx.update({ src: url, status: undefined } as Partial<ImageData>) : undefined),
                "Paste an image link…",
              ),
            );
          }
          return;
        }

        const frame = el("div", { className: "ed-image__frame" });
        if (data.width) frame.style.width = `${data.width}px`;
        const img = el("img", { alt: data.alt, draggable: false });
        img.setAttribute("loading", "lazy");
        img.setAttribute("decoding", "async");
        img.src = src;
        if (data.rotation) img.style.transform = `rotate(${data.rotation}deg)`;
        const crop = normalizeCrop(data.crop);
        if (crop) {
          frame.classList.add("ed-image__frame--cropped");
          img.style.width = `${100 / crop.width}%`;
          img.style.left = `${(-crop.x / crop.width) * 100}%`;
          img.style.top = `${(-crop.y / crop.height) * 100}%`;
          img.addEventListener("load", () => {
            frame.style.aspectRatio = `${img.naturalWidth * crop.width} / ${img.naturalHeight * crop.height}`;
          });
        }
        frame.append(img);

        if (ctx.editable) {
          // Resize handle: pointer drag + keyboard (Arrow keys, Shift = 10x).
          const handle = el("button", { type: "button", className: "ed-image__handle" });
          handle.setAttribute("aria-label", "Resize image. Use left and right arrow keys.");
          const setWidth = (w: number) => ctx.update({ width: Math.max(48, Math.round(w)) });
          handle.addEventListener("keydown", (e) => {
            const step = e.shiftKey ? 50 : 10;
            const current = data.width ?? frame.offsetWidth;
            if (e.key === "ArrowRight") setWidth(current + step);
            else if (e.key === "ArrowLeft") setWidth(current - step);
            else if (e.key === "Home") ctx.update({ width: null });
            else return;
            e.preventDefault();
            e.stopPropagation();
          });
          handle.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startW = frame.offsetWidth;
            handle.setPointerCapture?.(e.pointerId);
            const move = (m: PointerEvent) => (frame.style.width = `${Math.max(48, startW + (m.clientX - startX))}px`);
            const up = (u: PointerEvent) => {
              handle.removeEventListener("pointermove", move);
              handle.removeEventListener("pointerup", up);
              setWidth(startW + (u.clientX - startX));
            };
            handle.addEventListener("pointermove", move);
            handle.addEventListener("pointerup", up);
          });
          frame.append(handle);

          const tools = el("div", { className: "ed-media__tools" });
          tools.setAttribute("role", "toolbar");
          tools.setAttribute("aria-label", "Image tools");
          tools.append(
            button("⟳", () => ctx.update({ rotation: ((data.rotation + 90) % 360) as ImageData["rotation"] }), "Rotate 90°"),
            button("◻", () => ctx.update({ crop: { x: 0.125, y: 0, width: 0.75, height: 1 } }), "Crop to centre"),
            button("⤢", () => ctx.update({ crop: null, rotation: 0, width: null }), "Reset image"),
            button("⇤", () => ctx.update({ align: "left" }), "Align left"),
            button("↔", () => ctx.update({ align: "center" }), "Align centre"),
            button("⇥", () => ctx.update({ align: "right" }), "Align right"),
            button("⬌", () => ctx.update({ align: "wide" }), "Full width"),
          );
          const alt = el("input", {
            type: "text",
            value: data.alt,
            placeholder: "Alt text (describe the image)",
            className: "ed-image__alt",
          });
          alt.setAttribute("aria-label", "Alternative text");
          isolate(alt);
          alt.addEventListener("change", () => ctx.update({ alt: alt.value }));
          tools.append(alt);
          container.append(tools);
        }
        container.append(frame);

        if (ctx.editable) {
          const caption = el("input", {
            type: "text",
            value: data.caption,
            placeholder: "Add a caption",
            className: "ed-media__caption",
          });
          caption.setAttribute("aria-label", "Caption");
          isolate(caption);
          caption.addEventListener("change", () => ctx.update({ caption: caption.value }));
          container.append(caption);
        } else if (data.caption) {
          container.append(el("p", { className: "ed-media__caption", textContent: data.caption }));
        }
      };
      draw();
      return {
        update(next) {
          data = next;
          // Keep focus in caption/alt inputs while typing.
          const active = document.activeElement;
          if (active && container.contains(active) && active instanceof HTMLInputElement) return;
          draw();
        },
      };
    },
  });
}

/* ------------------------------------------------------------------ */
/* Video (provider embed or file)                                      */
/* ------------------------------------------------------------------ */

export function createVideoBlock(hooks: MediaBlockHooks) {
  return defineBlock<VideoData>({
    name: "video",
    title: "Video",
    description: "YouTube, Vimeo, Loom or a video file",
    icon: "video",
    group: "Media",
    keywords: ["youtube", "vimeo", "loom", "movie", "embed"],
    commands: ["/video"],
    estimatedHeight: 320,
    defaultData: () => ({ url: "", embedUrl: null, provider: null, title: "Video", aspectRatio: "16 / 9", caption: "" }),
    validate: (d): d is VideoData => typeof (d as Partial<VideoData>).url === "string",
    serializer: {
      toHTML: (d) => {
        if (d.embedUrl) {
          return `<iframe src="${escapeHtml(d.embedUrl)}" title="${escapeHtml(d.title)}" loading="lazy" allowfullscreen></iframe>`;
        }
        const src = sanitizeUrl(d.url);
        return src ? `<video src="${escapeHtml(src)}" controls></video>` : "";
      },
      toMarkdown: (d) => (d.url ? `[${d.title.replace(/[[\]]/g, "")}](${d.url})` : ""),
      toPlainText: (d) => d.caption || d.title,
    },
    render: (ctx) => {
      const { container } = ctx;
      container.classList.add("ed-video");
      let data = ctx.data;
      const draw = () => {
        container.replaceChildren();
        if (data.status === "uploading") {
          container.append(el("div", { className: "ed-media__status", textContent: "Uploading…" }));
          return;
        }
        // Re-derive embed URL from the provider list: never trust stored embedUrl blindly.
        const embed = data.url ? parseEmbed(data.url, hooks.embedProviders) : null;
        const fileSrc = !embed && data.url ? sanitizeUrl(data.url) : null;
        if (!embed && !fileSrc) {
          if (ctx.editable) {
            container.append(
              emptyState(
                "Video",
                () => hooks.pickAndUpload(ctx, "video/*"),
                (url) => {
                  const info = parseEmbed(url, hooks.embedProviders);
                  if (info)
                    ctx.update({
                      url,
                      embedUrl: info.embedUrl,
                      provider: info.provider,
                      title: info.title,
                      aspectRatio: info.aspectRatio,
                    });
                  else if (sanitizeUrl(url)) ctx.update({ url, embedUrl: null, provider: null });
                },
                "Paste a YouTube, Vimeo or video link…",
              ),
            );
          }
          return;
        }
        const frame = el("div", { className: "ed-video__frame" });
        frame.style.aspectRatio = embed?.aspectRatio ?? data.aspectRatio;
        if (embed) {
          const iframe = el("iframe", { src: embed.embedUrl, title: data.title || embed.title, allowFullscreen: true });
          iframe.setAttribute("loading", "lazy");
          iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation allow-popups");
          iframe.setAttribute("allow", "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen");
          iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
          frame.append(iframe);
        } else if (fileSrc) {
          const video = el("video", { controls: true, preload: "metadata", src: fileSrc });
          video.setAttribute("aria-label", data.title || "Video");
          frame.append(video);
        }
        container.append(frame);
        if (ctx.editable) {
          const caption = el("input", {
            type: "text",
            value: data.caption,
            placeholder: "Add a caption",
            className: "ed-media__caption",
          });
          caption.setAttribute("aria-label", "Caption");
          isolate(caption);
          caption.addEventListener("change", () => ctx.update({ caption: caption.value }));
          container.append(caption);
        } else if (data.caption) {
          container.append(el("p", { className: "ed-media__caption", textContent: data.caption }));
        }
      };
      draw();
      return {
        update(next) {
          const urlChanged = next.url !== data.url || next.status !== data.status;
          data = next;
          if (urlChanged) draw();
        },
      };
    },
  });
}

/* ------------------------------------------------------------------ */
/* Audio                                                               */
/* ------------------------------------------------------------------ */

export function createAudioBlock() {
  return defineBlock<AudioData>({
    name: "audio",
    title: "Audio",
    icon: "audio",
    group: "Media",
    keywords: ["sound", "podcast", "mp3"],
    commands: ["/audio"],
    estimatedHeight: 64,
    defaultData: () => ({ src: "", title: "Audio" }),
    validate: (d): d is AudioData => typeof (d as Partial<AudioData>).src === "string",
    serializer: {
      toHTML: (d) => {
        const src = sanitizeUrl(d.src);
        return src ? `<audio src="${escapeHtml(src)}" controls></audio>` : "";
      },
      toMarkdown: (d) => (d.src ? `[${d.title}](${d.src})` : ""),
      toPlainText: (d) => d.title,
    },
    render: (ctx) => {
      const src = sanitizeUrl(ctx.data.src);
      if (!src) {
        if (ctx.editable)
          ctx.container.append(
            emptyState(
              "Audio",
              null,
              (url) => (sanitizeUrl(url) ? ctx.update({ src: url }) : undefined),
              "Paste an audio file link…",
            ),
          );
        return;
      }
      const audio = el("audio", { controls: true, preload: "metadata", src });
      audio.setAttribute("aria-label", ctx.data.title || "Audio");
      ctx.container.append(audio);
    },
  });
}

export { DEFAULT_EMBED_PROVIDERS };
