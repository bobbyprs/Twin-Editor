import { DRAG_DROP_PASTE } from "@lexical/rich-text";
import { definePlugin, type EditorInstance, type EditorPlugin } from "@nemotron/core";
import {
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_LOW,
  PASTE_COMMAND,
} from "lexical";
import { createAudioBlock, createImageBlock, createVideoBlock, type MediaBlockHooks } from "./blocks";
import { DEFAULT_EMBED_PROVIDERS, type EmbedProvider, parseEmbed } from "./embeds";
import { type FilePolicy, type ProcessOptions, processImage, validateFile } from "./files";
import { dataUrlAdapter, type UploadAdapter } from "./upload";

export interface MediaPluginOptions {
  /** Where files go. Default: data URLs (fully offline). */
  upload?: UploadAdapter;
  /** Client-side compression for images. false to disable. */
  compress?: ProcessOptions | false;
  files?: FilePolicy;
  embedProviders?: EmbedProvider[];
  /** Turn a pasted bare video URL on an empty line into an embed. Default true. */
  autoEmbed?: boolean;
  onError?(error: Error): void;
}

export function mediaPlugin(options: MediaPluginOptions = {}): EditorPlugin {
  const adapter = options.upload ?? dataUrlAdapter();
  const providers = options.embedProviders ?? DEFAULT_EMBED_PROVIDERS;
  const compress = options.compress === false ? null : { maxWidth: 2560, maxHeight: 2560, quality: 0.85, ...options.compress };

  async function prepare(file: File): Promise<{ kind: "image" | "video" | "audio"; url: string }> {
    const check = await validateFile(file, options.files);
    if (!check.ok) throw new Error(check.reason);
    const blob = check.kind === "image" && compress && check.mime !== "image/gif" ? await processImage(file, compress) : file;
    const result = await adapter.upload(blob, {});
    return { kind: check.kind, url: result.url };
  }

  async function insertFiles(editor: EditorInstance, files: File[]): Promise<void> {
    for (const file of files) {
      const id = editor.blocks.insert(
        file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : "image",
        {
          status: "uploading",
        },
      );
      try {
        const { kind, url } = await prepare(file);
        const current = editor.blocks.getData(id) ?? {};
        if (kind === "image") editor.blocks.setData(id, { ...current, src: url, alt: "", status: undefined });
        else if (kind === "video") editor.blocks.setData(id, { ...current, url, title: file.name, status: undefined });
        else editor.blocks.setData(id, { ...current, src: url, title: file.name });
      } catch (error) {
        const current = editor.blocks.getData(id) ?? {};
        editor.blocks.setData(id, { ...current, status: "error", error: (error as Error).message });
        options.onError?.(error as Error);
      }
    }
  }

  return definePlugin({
    name: "@nemotron/media",
    setup(ctx) {
      const hooks: MediaBlockHooks = {
        embedProviders: providers,
        pickAndUpload(block, accept) {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = accept;
          input.addEventListener("change", async () => {
            const file = input.files?.[0];
            if (!file) return;
            block.update({ status: "uploading" } as never);
            try {
              const { kind, url } = await prepare(file);
              block.update(
                (kind === "image" ? { src: url, status: undefined } : { url, title: file.name, status: undefined }) as never,
              );
            } catch (error) {
              block.update({ status: "error", error: (error as Error).message } as never);
              options.onError?.(error as Error);
            }
          });
          input.click();
        },
      };
      ctx.registerBlock(createImageBlock(hooks));
      ctx.registerBlock(createVideoBlock(hooks));
      ctx.registerBlock(createAudioBlock());

      ctx.registerCommand<{ src?: string; alt?: string } | undefined>({
        id: "media.insertImage",
        label: "Insert image",
        run: (editor, args) => void editor.blocks.insert("image", args ?? {}),
      });
      ctx.registerCommand<string>({
        id: "media.insertVideo",
        label: "Insert video",
        run: (editor, url) => {
          const info = url ? parseEmbed(url, providers) : null;
          editor.blocks.insert(
            "video",
            info
              ? { url, embedUrl: info.embedUrl, provider: info.provider, title: info.title, aspectRatio: info.aspectRatio }
              : { url: url ?? "" },
          );
        },
      });
      ctx.registerCommand<File[]>({
        id: "media.uploadFiles",
        label: "Upload files",
        run: (editor, files) => void insertFiles(editor, files),
      });

      // Drag & drop and clipboard file paste.
      ctx.onDispose(
        ctx.lexical.registerCommand(
          DRAG_DROP_PASTE,
          (files) => {
            const media = files.filter((f) => /^(image|video|audio)\//.test(f.type));
            if (media.length === 0) return false;
            void insertFiles(ctx.editor, media);
            return true;
          },
          COMMAND_PRIORITY_LOW,
        ),
      );

      if (options.autoEmbed !== false) {
        ctx.onDispose(
          ctx.lexical.registerCommand(
            PASTE_COMMAND,
            (event) => {
              if (!(event instanceof ClipboardEvent) || !event.clipboardData) return false;
              const text = event.clipboardData.getData("text/plain").trim();
              if (!text || /\s/.test(text)) return false;
              const info = parseEmbed(text, providers);
              if (!info) return false;
              const onEmptyLine = ctx.lexical.getEditorState().read(() => {
                const sel = $getSelection();
                if (!$isRangeSelection(sel) || !sel.isCollapsed()) return false;
                const block = sel.anchor.getNode().getTopLevelElement();
                return $isParagraphNode(block) && block.getTextContentSize() === 0;
              });
              if (!onEmptyLine) return false;
              event.preventDefault();
              ctx.editor.blocks.insert("video", {
                url: text,
                embedUrl: info.embedUrl,
                provider: info.provider,
                title: info.title,
                aspectRatio: info.aspectRatio,
              });
              return true;
            },
            COMMAND_PRIORITY_CRITICAL,
          ),
        );
      }
    },
  });
}
