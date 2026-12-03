// Posts weblog entries to Mastodon directly, using a personal access token
// (Mastodon → Preferences → Development). No OAuth flow needed.

import { requestUrl, RequestUrlResponse } from "obsidian";
import GraphemeSplitter from "grapheme-splitter";
import { CombinedSettings, MastodonVisibility } from "./types";

export interface TootImage {
  url: string;
  alt: string;
}

export interface TootDraft {
  text: string;
  images: TootImage[];
  visibility: MastodonVisibility;
}

export interface TootSource {
  title: string;
  link: string;
  body: string; // markdown, after wikilinks are resolved
  tags: string[];
}

export const MAX_TOOT_IMAGES = 4;
const DEFAULT_MAX_CHARACTERS = 500;
// Mastodon counts every link as 23 characters, however long it is.
const LINK_LENGTH = 23;
const URL_PATTERN = /https?:\/\/[^\s)]+/g;

export class MastodonPoster {
  private infoCache: { instance: string; maxCharacters: number; markdown: boolean } | null = null;

  constructor(private settings: CombinedSettings) {}

  get isConfigured(): boolean {
    return Boolean(this.settings.enableMastodon && this.instance && this.settings.mastodonToken?.trim());
  }

  private get instance(): string {
    const raw = this.settings.mastodonInstance?.trim() ?? "";
    if (!raw) return "";
    return (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).replace(/\/+$/, "");
  }

  private get authHeader() {
    return { Authorization: `Bearer ${this.settings.mastodonToken?.trim() ?? ""}` };
  }

  // ===== Building the toot =====

  /** Fills the titled or untitled template, like RelayNook's per-feed templates. */
  // On servers that take Markdown (glitch-soc, e.g. social.lol) the body keeps its
  // formatting, so [text](url) stays a real link; elsewhere it's plain text.
  async renderToot(source: TootSource): Promise<string> {
    const template = source.title.trim()
      ? this.settings.mastodonTitledTemplate || "{{title}} - {{link}}"
      : this.settings.mastodonUntitledTemplate || "{{content}}\n\n{{link}}";
    const content = (await this.supportsMarkdown()) ? this.markdownText(source.body) : this.plainText(source.body);
    const tokens: Record<string, string> = {
      "{{title}}": source.title.trim(),
      "{{link}}": source.link,
      "{{content}}": content,
      "{{summary}}": content.split(/\n{2,}/)[0] ?? "",
      "{{tags}}": source.tags.join(", "),
      "{{hashtags}}": source.tags.map(toHashtag).filter(Boolean).join(" "),
    };
    return template
      .replace(/{{\w+}}/g, (token) => tokens[token] ?? token)
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /** Markdown images (![alt](url)) in the post, in order. Local embeds aren't online, so they're left out. */
  findImages(body: string): TootImage[] {
    return [...body.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ alt: m[1].trim(), url: m[2] }));
  }

  /** The post as Markdown, for servers that render it: only images are dropped (they're attached instead). */
  markdownText(body: string): string {
    return withoutImages(body)
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /** The post as plain text: images dropped (they're attached instead), links written out. */
  plainText(body: string): string {
    return withoutImages(body)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, url: string) => (text.trim() === url ? url : `${text} (${url})`))
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/`{3}[^\n]*\n?/g, "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/^\s*([*-]){3,}\s*$/gm, "")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /** Characters as Mastodon counts them: graphemes, with each link as 23. */
  countCharacters(text: string): number {
    const counted = text.replace(URL_PATTERN, "x".repeat(LINK_LENGTH));
    return new GraphemeSplitter().countGraphemes(counted);
  }

  /** The instance's toot length limit (500 on most servers). */
  async maxCharacters(): Promise<number> {
    return (await this.instanceInfo()).maxCharacters;
  }

  /** Whether the server accepts Markdown posts (it lists text/markdown as a supported type). */
  async supportsMarkdown(): Promise<boolean> {
    return (await this.instanceInfo()).markdown;
  }

  private async instanceInfo() {
    const instance = this.instance;
    if (this.infoCache?.instance === instance) return this.infoCache;
    let maxCharacters = DEFAULT_MAX_CHARACTERS;
    let markdown = false;
    try {
      const resp = await requestUrl({ url: `${instance}/api/v2/instance`, throw: false });
      const statuses = resp.status < 400 ? resp.json?.configuration?.statuses : undefined;
      const max = Number(statuses?.max_characters);
      if (Number.isFinite(max) && max > 0) maxCharacters = max;
      markdown = Array.isArray(statuses?.supported_mime_types) && statuses.supported_mime_types.includes("text/markdown");
    } catch {
      // Unreachable or not Mastodon-like: plain text and the usual limit are safe.
      // Don't cache, so the next toot asks again.
      return { instance, maxCharacters, markdown };
    }
    this.infoCache = { instance, maxCharacters, markdown };
    return this.infoCache;
  }

  // ===== Talking to Mastodon =====

  /** Returns the account name the token belongs to, e.g. @eric@social.lol. */
  async verify(): Promise<string> {
    const resp = await requestUrl({
      url: `${this.instance}/api/v1/accounts/verify_credentials`,
      headers: this.authHeader,
      throw: false,
    });
    this.check(resp, "Couldn't sign in");
    return `@${resp.json.acct}@${new URL(this.instance).host}`;
  }

  /** Uploads the images, posts the toot, and returns the toot's URL. */
  async post(draft: TootDraft, idempotencyKey: string): Promise<string> {
    const mediaIds: string[] = [];
    for (const image of draft.images.slice(0, MAX_TOOT_IMAGES)) mediaIds.push(await this.uploadImage(image));

    // Must match how renderToot built the text: Markdown only where the server renders it.
    const markdown = await this.supportsMarkdown();
    const resp = await requestUrl({
      method: "POST",
      url: `${this.instance}/api/v1/statuses`,
      headers: { ...this.authHeader, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({
        status: draft.text,
        visibility: draft.visibility,
        media_ids: mediaIds,
        ...(markdown ? { content_type: "text/markdown" } : {}),
      }),
      throw: false,
    });
    this.check(resp, "Mastodon didn't accept the post");
    const url = resp.json?.url;
    if (typeof url !== "string" || !url) throw new Error("Mastodon's response had no link to the post.");
    return url;
  }

  private async uploadImage(image: TootImage): Promise<string> {
    const download = await requestUrl({ url: image.url, throw: false });
    if (download.status >= 400) throw new Error(`Couldn't download ${image.url} (${download.status}).`);

    const type = header(download, "content-type")?.split(";")[0].trim() || guessImageType(image.url);
    const name = decodeURIComponent(image.url.split("/").pop()?.split("?")[0] || "image");
    const boundary = `----omglol${Date.now().toString(16)}`;
    const body = multipart(boundary, [
      { name: "file", filename: name, type, data: new Uint8Array(download.arrayBuffer) },
      ...(image.alt ? [{ name: "description", data: image.alt }] : []),
    ]);

    const resp = await requestUrl({
      method: "POST",
      url: `${this.instance}/api/v2/media`,
      headers: { ...this.authHeader, "Content-Type": `multipart/form-data; boundary=${boundary}` },
      body,
      throw: false,
    });
    this.check(resp, `Couldn't upload ${name}`);
    const id = String(resp.json?.id ?? "");
    if (!id) throw new Error(`Mastodon didn't return an id for ${name}.`);

    // 202 means the server is still processing it; wait before attaching.
    if (resp.status === 202) await this.waitForMedia(id);
    return id;
  }

  private async waitForMedia(id: string) {
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise((r) => window.setTimeout(r, 1000));
      const resp = await requestUrl({ url: `${this.instance}/api/v1/media/${id}`, headers: this.authHeader, throw: false });
      if (resp.status === 200) return;
      if (resp.status !== 206) this.check(resp, "An image upload failed");
    }
    throw new Error("Mastodon is taking too long to process an image. Try again in a minute.");
  }

  private check(resp: RequestUrlResponse, what: string) {
    if (resp.status < 400) return;
    let detail = "";
    try {
      detail = resp.json?.error ?? "";
    } catch {
      // not JSON
    }
    throw new Error(`${what} (${resp.status}${detail ? `: ${detail}` : ""}).`);
  }
}

/** Drops images and embeds; they're attached to the toot instead (or aren't online). */
function withoutImages(body: string): string {
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/<img[^>]*>/gi, "");
}

function toHashtag(tag: string): string {
  const clean = tag.replace(/[^\p{L}\p{N}_]+/gu, "");
  return clean ? `#${clean}` : "";
}

function header(resp: RequestUrlResponse, name: string): string | undefined {
  const key = Object.keys(resp.headers ?? {}).find((k) => k.toLowerCase() === name);
  return key ? resp.headers[key] : undefined;
}

function guessImageType(url: string): string {
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase();
  const types: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
    webp: "image/webp", heic: "image/heic", avif: "image/avif",
  };
  return types[ext ?? ""] ?? "application/octet-stream";
}

interface MultipartPart {
  name: string;
  data: string | Uint8Array;
  filename?: string;
  type?: string;
}

// requestUrl can't send FormData, so the multipart body is built by hand.
function multipart(boundary: string, parts: MultipartPart[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename) head += `; filename="${part.filename.replace(/"/g, "")}"`;
    head += "\r\n";
    if (part.type) head += `Content-Type: ${part.type}\r\n`;
    chunks.push(encoder.encode(`${head}\r\n`));
    chunks.push(typeof part.data === "string" ? encoder.encode(part.data) : part.data);
    chunks.push(encoder.encode("\r\n"));
  }
  chunks.push(encoder.encode(`--${boundary}--\r\n`));

  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out.buffer;
}
