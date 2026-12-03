// One note per some.pics picture. The note is named after the upload date and
// description, and links back with `somepics: <link>` in its frontmatter:
//
//   ---
//   date: 2026-10-24T09:08:00
//   somepics: https://pics.runs.lol/6adcbbe50ec53
//   mastodon: https://social.lol/@you/117496278924460330
//   tags:
//     - dogs
//     - Dogs/Darby
//   ---
//   ![alt text](https://cdn.some.pics/you/6adcbbe50ec53.jpg)
//   *Description*
//
//   ***
//   Additional Information:
//   * Original: IMG_1228.jpeg
//   * Date Taken: 2026-10-24 9:02 AM
//   * Posted in: [[2026-10-24_i-want-to-say-darby]]
//
// some.pics stays the source for the description, alt text, flat tags and
// Mastodon link; the note is refreshed from it after each upload or edit.
// Nested tags (Dogs/Darby) are Obsidian-only and are kept as they are.

import { App, TFile, moment as obsidianMoment, normalizePath, parseYaml } from "obsidian";
import { CombinedSettings } from "./types";

const moment = obsidianMoment as unknown as typeof import("moment");

// some.pics ids are 13 lowercase hex characters.
const PIC_ID = /([0-9a-f]{13})(?:\.[a-z]+)?\/?(?:[?#].*)?$/i;

export interface SomePic {
  id: string;
  url: string; // the image itself, on cdn.some.pics
  description?: string;
  alt_text?: string;
  tags?: string[];
  created?: number; // unix seconds
  exif?: Record<string, string>;
  mastodon?: { state?: string; url?: string };
  hide_from_public?: boolean;
}

export interface NewPicNote {
  originalFilename?: string;
  sourceNote?: TFile | null; // the note that was open when it was uploaded
}

export class PicNotes {
  constructor(private app: App, private settings: CombinedSettings) {}

  /** The picture's public page, on your own domain when one is set. */
  pageUrl(picId: string): string {
    const base = this.settings.picsBaseUrl?.trim().replace(/\/+$/, "") || `https://${this.settings.username}.some.pics`;
    return `${base}/${picId}`;
  }

  /** The id at the end of a some.pics link, image URL, or `somepics:` value. */
  static idFromUrl(url: string): string | null {
    return PIC_ID.exec(url.trim())?.[1]?.toLowerCase() ?? null;
  }

  /** The picture id of a picture note, from its `somepics:` frontmatter. */
  idForNote(file: TFile | null): string | null {
    if (!file || file.extension !== "md") return null;
    const value = this.app.metadataCache.getFileCache(file)?.frontmatter?.somepics;
    return typeof value === "string" ? PicNotes.idFromUrl(value) : null;
  }

  /** The picture note for an id, if there is one. */
  findNote(picId: string): TFile | null {
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (this.idForNote(file) === picId) return file;
    }
    return null;
  }

  // ===== Creating =====

  async createNote(pic: SomePic, extra: NewPicNote): Promise<TFile> {
    const uploaded = pic.created ? moment.unix(pic.created) : moment();
    const folder = this.folderFor(uploaded);
    await this.ensureFolder(folder);
    const name = `${uploaded.format("YYYY-MM-DD")}_${this.slugFor(pic, extra)}`;
    const path = this.freePath(folder, name);

    const tags = (pic.tags ?? []).map((t) => `  - ${t}`);
    const frontmatter = [
      "---",
      `date: ${uploaded.format("YYYY-MM-DDTHH:mm:ss")}`,
      `somepics: ${this.pageUrl(pic.id)}`,
      ...(this.mastodonUrl(pic) ? [`mastodon: ${this.mastodonUrl(pic)}`] : []),
      ...(tags.length > 0 ? ["tags:", ...tags] : []),
      "---",
    ];

    const info: string[] = [];
    if (extra.originalFilename) info.push(`* Original: ${extra.originalFilename}`);
    const taken = takenOn(pic);
    if (taken) info.push(`* Date Taken: ${taken}`);
    if (extra.sourceNote) info.push(`* Posted in: [[${extra.sourceNote.basename}]]`);

    const body = [imageLine(pic), ...descriptionLines(pic.description)];
    if (info.length > 0) body.push("", "***", "Additional Information:", ...info);

    return this.app.vault.create(path, [...frontmatter, ...body].join("\n") + "\n");
  }

  private folderFor(uploaded: moment.Moment): string {
    const base = normalizePath(this.settings.picNotesPath?.trim() || "some.pics");
    switch (this.settings.picNotesOrganize ?? "year") {
      case "none":
        return base;
      case "month":
        return normalizePath(`${base}/${uploaded.format("YYYY")}/${uploaded.format("MM")}`);
      default:
        return normalizePath(`${base}/${uploaded.format("YYYY")}`);
    }
  }

  /** First words of the description, else the alt text, else the file name, else the id. */
  private slugFor(pic: SomePic, extra: NewPicNote): string {
    for (const source of [pic.description, pic.alt_text, extra.originalFilename?.replace(/\.[^.]+$/, "")]) {
      const words = (source ?? "")
        .toLowerCase()
        .replace(/['’"]/g, "")
        .match(/[a-z0-9]+/g);
      if (words && words.length > 0) return words.slice(0, this.settings.slugWordCount || 5).join("-");
    }
    return pic.id;
  }

  // Unique across the whole vault, not just the folder: a picture described
  // with a post's first words would otherwise share the post's name, and
  // [[links]] to either would be ambiguous.
  private freePath(folder: string, name: string): string {
    const taken = new Set(this.app.vault.getMarkdownFiles().map((f) => f.basename.toLowerCase()));
    let candidate = name;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name}-${n}`;
    return normalizePath(`${folder}/${candidate}.md`);
  }

  private async ensureFolder(path: string) {
    let current = "";
    for (const part of path.split("/")) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(current)) await this.app.vault.createFolder(current);
    }
  }

  // ===== Refreshing =====

  /**
   * Brings the note in line with some.pics: the image's alt text, the
   * description, the flat tags and the Mastodon link. Nested tags, the
   * Additional Information, and anything else you've written are left alone.
   */
  async refreshNote(file: TFile, pic: SomePic) {
    await this.app.vault.process(file, (text) => {
      const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text);
      if (!fm) return text;
      const body = refreshBody(text.slice(fm[0].length), pic);
      const head = refreshFrontmatter(fm[1], pic, this.mastodonUrl(pic));
      return `---\n${head}\n---\n${body}`;
    });
  }

  /**
   * What the note says about the picture: the image's alt text, the italic
   * description lines under it, and the flat tags. Null if the image line is missing.
   */
  async readNote(file: TFile, picId: string): Promise<{ description: string; altText: string; tags: string[] } | null> {
    const text = await this.app.vault.read(file);
    const lines = text.replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n");
    const at = lines.findIndex((l) => {
      const m = /^!\[[^\]]*\]\(([^)\s]+)\)/.exec(l.trim());
      return m !== null && PicNotes.idFromUrl(m[1]) === picId;
    });
    if (at === -1) return null;
    const altText = /^!\[([^\]]*)\]/.exec(lines[at].trim())?.[1].trim() ?? "";
    const description: string[] = [];
    for (let i = at + 1; i < lines.length && /^\*(?!\*).*\*$/.test(lines[i].trim()); i++) {
      description.push(lines[i].trim().slice(1, -1).replace(/\\\*/g, "*"));
    }
    // Each italic line is a paragraph (blank lines can't sit inside the italic block).
    return { description: description.join("\n\n"), altText, tags: this.flatTags(file) };
  }

  /** Flat tags in the note (Obsidian-only nested tags left out), for the edit window. */
  flatTags(file: TFile): string[] {
    const tags = this.app.metadataCache.getFileCache(file)?.frontmatter?.tags;
    const list = Array.isArray(tags) ? tags : typeof tags === "string" ? tags.split(/[,\s]+/) : [];
    return list.map((t) => String(t).trim()).filter((t) => t !== "" && !t.includes("/"));
  }

  private mastodonUrl(pic: SomePic): string {
    return pic.mastodon?.state === "posted" && pic.mastodon.url ? pic.mastodon.url : "";
  }
}

// ===== Note text helpers (no Obsidian calls) =====

function imageLine(pic: SomePic): string {
  const alt = (pic.alt_text ?? "").replace(/[[\]\n]/g, " ").trim();
  return `![${alt}](${pic.url})`;
}

/** The description in italics, one line per paragraph line so the italics never span a blank line. */
function descriptionLines(description?: string): string[] {
  return (description ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .map((l) => `*${l.replace(/\*/g, "\\*")}*`);
}

/** When the photo was taken, from some.pics' EXIF, as "2026-10-24 9:02 AM". */
function takenOn(pic: SomePic): string {
  const exif = pic.exif ?? {};
  for (const key of ["Date/Time Original", "Create Date"]) {
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(exif[key] ?? "");
    if (m) return moment(`${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`, "YYYY-MM-DD HH:mm").format("YYYY-MM-DD h:mm A");
  }
  return "";
}

/** Replaces the picture's image line and the italic description lines right after it. */
function refreshBody(body: string, pic: SomePic): string {
  const lines = body.split("\n");
  const at = lines.findIndex((l) => l.includes(`](${pic.url})`) || PicNotes.idFromUrl(l.replace(/\)\s*$/, "")) === pic.id);
  if (at === -1) return body;
  let end = at + 1;
  while (end < lines.length && /^\*(?!\*).*\*$/.test(lines[end].trim())) end++;
  lines.splice(at, end - at, imageLine(pic), ...descriptionLines(pic.description));
  return lines.join("\n");
}

/** Updates flat tags and the Mastodon link, keeping nested tags and every other field as written. */
function refreshFrontmatter(yaml: string, pic: SomePic, mastodonUrl: string): string {
  let data: Record<string, unknown>;
  try {
    data = (parseYaml(yaml) as Record<string, unknown> | null) ?? {};
  } catch {
    return yaml;
  }
  const current = Array.isArray(data.tags) ? data.tags.map(String) : [];
  const nested = current.filter((t) => t.includes("/"));
  // Keep your capitalization for tags some.pics still has, e.g. Dogs for dogs.
  const flat = (pic.tags ?? []).map((t) => current.find((c) => c.toLowerCase() === t.toLowerCase()) ?? t);
  const tags = [...flat, ...nested];

  const lines = yaml.split("\n");
  const out: string[] = [];
  let sawMastodon = false;
  let sawTags = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^tags:/.test(line)) {
      // Skip the old list (inline or indented items) and write the new one.
      while (i + 1 < lines.length && /^\s+-\s/.test(lines[i + 1])) i++;
      sawTags = true;
      if (tags.length > 0) out.push("tags:", ...tags.map((t) => `  - ${t}`));
      continue;
    }
    if (/^mastodon:/.test(line)) {
      sawMastodon = true;
      if (mastodonUrl) out.push(`mastodon: ${mastodonUrl}`);
      continue;
    }
    out.push(line);
  }
  if (!sawMastodon && mastodonUrl) {
    const at = out.findIndex((l) => /^somepics:/.test(l));
    out.splice(at === -1 ? out.length : at + 1, 0, `mastodon: ${mastodonUrl}`);
  }
  if (!sawTags && tags.length > 0) out.push("tags:", ...tags.map((t) => `  - ${t}`));
  return out.join("\n");
}
