// picsuploader.ts

import { errorMessage } from "./errors";
import { App, Notice, TFile, MarkdownView, requestUrl, Editor, moment as obsidianMoment } from "obsidian";

export interface ImageContext {
  file?: TFile;
  url?: string;
  altText: string;
  caption: string;
}

// Obsidian bundles moment and exports the value, but its type loses its call
// signature through the re-export — cast back to the real (type-only) shape.
const moment = obsidianMoment as unknown as typeof import("moment");
import { CombinedSettings } from "./types";
import OmglolPublish from "./main";
import exifr from "exifr"; // for EXIF log
import { PicUploadModal } from "./picsuploadmodal";
import { PicNotes, SomePic } from "./picnotes";

export class PicsUploader {
  app: App;
  settings: CombinedSettings;
  plugin: OmglolPublish;
  picNotes: PicNotes;

  constructor(app: App, settings: CombinedSettings, plugin: OmglolPublish) {
    this.app = app;
    this.settings = settings;
    this.plugin = plugin;
    this.picNotes = new PicNotes(app, settings);
  }

  /** The picture id when the active note is a picture note (has `somepics:`). */
  public picIdForActiveNote(): string | null {
    return this.picNotes.idForNote(this.app.workspace.getActiveFile());
  }

  // === Upload just the embed (local or remote) on the current line ===
  async uploadSelectedImage() {
    const editor = this.app.workspace.getActiveViewOfType(MarkdownView)?.editor;
    if (!editor) {
      new Notice("No active editor");
      return;
    }

    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);

    // Case 1: Obsidian-style embed
    const embedMatch = line.match(/!\[\[(.*?)\]\]/);

    // Case 2: Markdown-style remote image
    const remoteMatch = line.match(/!\[.*?\]\((https?:\/\/[^\s)]+\.(?:jpg|jpeg|png|gif|webp))\)/i);

    // 🟣 No match at all
    if (!embedMatch && !remoteMatch) {
      new Notice("No image embed or remote image found on this line.");
      return;
    }

    // 🟢 Remote image URL (Bunny, CDN, etc.)
    if (remoteMatch) {
      const remoteUrl = remoteMatch[1];
      new Notice("Uploading remote image to some.pics...");
      try {
        const uploadedUrl = await this.uploadFile(remoteUrl);
        const altText = remoteUrl.split("/").pop() || "image";
        const replacement = `![${altText}](${uploadedUrl})`;
        editor.setLine(cursor.line, line.replace(remoteMatch[0], replacement));
        new Notice("✅ Uploaded remote image to some.pics!");
      } catch (err) {
        console.error("Upload failed:", err);
        new Notice("❌ Upload failed. See console for details.");
      }
      return;
    }

    // 🟣 Local embed (existing behavior)
    const filename = embedMatch![1];
    await this.uploadAndReplace(editor, embedMatch![0], filename);
  }


  // === Upload all embeds in the current note (replace all after uploads) ===
  async uploadAllEmbedsInNote() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("No active editor");
      return;
    }

    const editor = view.editor;
    const text = editor.getValue();
    const matches = [...text.matchAll(/!\[\[(.*?)\]\]/g)];

    if (matches.length === 0) {
      new Notice("No image embeds found in this note.");
      return;
    }

    let uploaded = 0;
    const replacements: { embed: string; replacement: string }[] = [];
    const progressNotice = new Notice("Preparing uploads...", 0);

    for (const [fullMatch, filename] of matches) {
      uploaded++;
      progressNotice.setMessage(`Uploading ${uploaded} of ${matches.length}...`);

      const file = this.app.metadataCache.getFirstLinkpathDest(filename, "");
      if (!(file instanceof TFile)) continue;

      try {
        const uploadedUrl = await this.uploadFile(file);
        const altText = file.basename;

        replacements.push({
          embed: fullMatch,
          replacement: `![${altText}](${uploadedUrl})`,
        });

        if (this.settings.deleteAfterUpload) {
          await this.app.fileManager.trashFile(file);
        }
      } catch (e) {
        console.error(`Upload failed for ${filename}:`, e);
        new Notice(`Upload failed for ${filename}. See console.`);
      }
    }

    let updated = editor.getValue();
    for (const { embed, replacement } of replacements) {
      updated = updated.replace(embed, replacement);
    }
    editor.setValue(updated);

    progressNotice.hide();
    new Notice(`Done: ${uploaded} image(s) uploaded to some.pics ✅`);
  }

  // === Upload a single embed (helper) ===
  private async uploadAndReplace(editor: Editor, embed: string, filename: string) {
    const file = this.app.metadataCache.getFirstLinkpathDest(filename, "");
    if (!(file instanceof TFile)) {
      console.warn(`File not found: ${filename}`);
      return;
    }

    try {
      new Notice(`Uploading ${filename}...`);

      const uploadedUrl = await this.uploadFile(file);
      const altText = file.basename;

      const updated = editor.getValue().replace(embed, `![${altText}](${uploadedUrl})`);
      editor.setValue(updated);

      if (this.settings.deleteAfterUpload) {
        await this.app.fileManager.trashFile(file);
      }

      new Notice(`Uploaded ${filename} ✅`);
    } catch (e) {
      console.error(`Upload failed for ${filename}:`, e);
      new Notice(`Upload failed for ${filename}. See console.`);
    }
  }

  // === Core upload logic ===
    public async uploadFile(
      fileOrUrl: TFile | File | string,
      description: string = "",
      hidden?: boolean,
      altText?: string,
      tags?: string,
      postToMastodon: boolean = false
    ): Promise<string> {
      try {
        let uploadedUrl = "";
        let picId = "";
        let filename = "";
        let originalFilename = "";
        let arrayBuffer: ArrayBuffer;
        // The note being written when the picture was uploaded, e.g. a blog post.
        // A photo picked from the device isn't part of any note.
        const activeNote = fileOrUrl instanceof File ? null : this.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? null;
        const sourceNote = activeNote && !this.picNotes.idForNote(activeNote) ? activeNote : null;

        // === CASE 1: Remote URL upload (e.g. Bunny CDN image) ===
        if (typeof fileOrUrl === "string" && fileOrUrl.startsWith("http")) {
          filename = fileOrUrl.split("/").pop() || "remote-image.jpg";
          originalFilename = decodeURIComponent(filename.split("?")[0]);
          const remoteResp = await requestUrl({ url: fileOrUrl, method: "GET" });
          if (!remoteResp.arrayBuffer) throw new Error("Failed to download remote image.");
          arrayBuffer = remoteResp.arrayBuffer;
        }

        // === CASE 2: Image in the vault ===
        else if (fileOrUrl instanceof TFile) {
          filename = fileOrUrl.basename;
          originalFilename = fileOrUrl.name;
          arrayBuffer = await this.app.vault.readBinary(fileOrUrl);
        }

        // === CASE 3: Photo picked from the device (not in the vault) ===
        else if (fileOrUrl instanceof File) {
          filename = fileOrUrl.name.replace(/\.[^.]+$/, "");
          originalFilename = fileOrUrl.name;
          arrayBuffer = await fileOrUrl.arrayBuffer();
        } else {
          throw new Error("Invalid input type for uploadFile");
        }

        // === Step 1: Upload to some.pics ===
        const postResp = await requestUrl({
          url: `https://api.omg.lol/address/${this.settings.username}/pics/upload`,
          method: "POST",
          headers: {
            "Authorization": `Bearer ${this.settings.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            pic: this.arrayBufferToBase64(arrayBuffer),
            tags: this.settings.defaultPicsTags || "",
          }),
        });

        if (postResp.status !== 200) {
          console.error("Upload failed response:", postResp);
          throw new Error(`Upload failed, status ${postResp.status}`);
        }

        picId = postResp.json?.response?.id;
        uploadedUrl = postResp.json?.response?.url;
        if (!picId || !uploadedUrl) throw new Error("No ID/URL returned from API");

        // === Step 2: Add metadata ===
        let finalAltText = altText;
        if (!finalAltText) {
          finalAltText = filename;
        }

        // Combine modal-entered tags with defaults if both exist
        const combinedTags =
          tags && this.settings.defaultPicsTags
            ? `${this.settings.defaultPicsTags}, ${tags}`
            : tags || this.settings.defaultPicsTags || "";

        const body: Record<string, unknown> = {
          description,
          alt_text: finalAltText,
          tags: combinedTags,
        };



        if (hidden === undefined || hidden === true) {
          body.hide_from_public = true;
        }


        const putResp = await requestUrl({
          url: `https://api.omg.lol/address/${this.settings.username}/pics/${picId}`,
          method: "PUT",
          headers: {
            "Authorization": `Bearer ${this.settings.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });

        if (putResp.status !== 200) {
          console.warn("Metadata update failed:", putResp);
        }

        // Cross-post after metadata so the post carries description/alt text
        if (postToMastodon) {
          await this.postToMastodon(picId);
        }

        // Read it back for the EXIF date, final tags and Mastodon link.
        const pic = (this.settings.createPicNotes || this.settings.maintainPicsLog)
          ? await this.fetchMetadata(picId, true)
          : null;

        let picNote: TFile | null = null;
        if (this.settings.createPicNotes && pic) {
          try {
            picNote = await this.picNotes.createNote(pic, { originalFilename, sourceNote });
          } catch (err) {
            console.error("Failed to create the picture note:", err);
            new Notice("Uploaded, but the picture note couldn't be created. See console.");
          }
        }

        // === Log all uploads (local or remote) ===
        await this.logUpload(originalFilename, uploadedUrl, picId, {
          file: fileOrUrl instanceof TFile ? fileOrUrl : undefined,
          pic,
          picNote,
          sourceNote,
        });

        return uploadedUrl;
      } catch (err) {
        console.error("❌ Upload failed:", err);
        new Notice(`Upload failed: ${errorMessage(err)}`);
        throw err;
      }
    }

  // === Upload logging ===
  private async logUpload(
    originalFilename: string,
    uploadedUrl: string,
    picId: string,
    context: { file?: TFile; pic: SomePic | null; picNote: TFile | null; sourceNote: TFile | null }
  ) {
    if (!this.settings.maintainPicsLog) return;
    const { file, pic, picNote, sourceNote } = context;

    const noteLink = sourceNote ? `[[${sourceNote.basename}]]` : "";
    const uploadedOn = moment().format("YYYY-MM-DD HH:mm:ss");

    let takenOn = "";
    if (file) {
      try {
        const arrayBuffer = await this.app.vault.readBinary(file);
        const exifData = await exifr.parse(arrayBuffer, ["DateTimeOriginal"]);
        if (exifData?.DateTimeOriginal) {
          takenOn = moment(exifData.DateTimeOriginal).format("YYYY-MM-DD HH:mm:ss");
        }
      } catch (err) {
        console.warn(`No EXIF date for ${originalFilename}`, err);
      }
    }
    // Remote uploads: some.pics read the EXIF for us.
    const exifDate = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(pic?.exif?.["Date/Time Original"] ?? "");
    if (!takenOn && exifDate) takenOn = `${exifDate[1]}-${exifDate[2]}-${exifDate[3]} ${exifDate[4]}`;

    // Build links
    const editLink = `[✏️](edit-somepics-${picId})`;
    const webLink = `[📷](${this.picNotes.pageUrl(picId)})`;
    const uploadedOnLink = `[${uploadedOn}](${uploadedUrl})`;
    // With picture notes on, the file name links to the picture's note. The pipe is escaped for the table.
    const nameCell = picNote ? `[[${picNote.basename}\\|${originalFilename}]]` : originalFilename;

    const logRow =
      `| ${editLink} | ${webLink} | ${nameCell} | ${noteLink} | ${uploadedOnLink} | ${takenOn} |\n`;

    try {
      const basePath = this.settings.picsLogPath?.trim() || "_pics-upload-log.md";
      const baseName = basePath.replace(/\.md$/, "");
      const indexPath = basePath;

      if (this.settings.monthlyPicsLogs) {
        const monthKey = moment().format("YYYY-MM");

        // Folder with same name as index (minus .md)
        const monthlyFolder = baseName;
        const logPath = `${monthlyFolder}/${monthKey}.md`;

        // ✅ Ensure monthly folder exists
        const folderExists = await this.app.vault.adapter.stat(monthlyFolder).catch(() => null);
        if (!folderExists) {
          await this.app.vault.createFolder(monthlyFolder).catch((err) => {
            console.error("Failed to create monthly log folder:", err);
          });
        }

        const existing = await this.app.vault.adapter.read(logPath).catch(() => null);
        if (!existing) {
          const header =
            `# ${baseName} (${monthKey})\n\n` +
            `| Edit | Web | Original Filename | Note | Uploaded On | Taken On |\n` +
            `|------|-----|-------------------|------|-------------|----------|\n`;
          await this.app.vault.adapter.write(logPath, header + logRow);

          // Update index
          const indexExisting = await this.app.vault.adapter.read(indexPath).catch(() => null);
          const monthLink = `- [[${logPath}]]\n`; // vault-relative
          if (!indexExisting) {
            await this.app.vault.adapter.write(indexPath, `# ${baseName} Index\n\n` + monthLink);
          } else if (!indexExisting.includes(logPath)) {
            await this.app.vault.adapter.append(indexPath, monthLink);
          }
        } else {
          await this.app.vault.adapter.append(logPath, logRow);
        }
      } else {
        // === Single log file ===
        const logPath = indexPath;

        // ✅ Ensure folder for single log exists if nested
        const folder = logPath.split("/").slice(0, -1).join("/");
        if (folder) {
          const folderExists = await this.app.vault.adapter.stat(folder).catch(() => null);
          if (!folderExists) {
            await this.app.vault.createFolder(folder).catch((err) => {
              console.error("Failed to create log folder:", err);
            });
          }
        }

        const existing = await this.app.vault.adapter.read(logPath).catch(() => null);
        if (!existing) {
          const header =
            `# ${baseName}\n\n` +
            `| Edit | Web | Original Filename | Note | Uploaded On | Taken On |\n` +
            `|------|-----|-------------------|------|-------------|----------|\n`;
          await this.app.vault.adapter.write(logPath, header + logRow);
        } else {
          await this.app.vault.adapter.append(logPath, logRow);
        }
      }
    } catch (err) {
      console.error("Failed to update pics upload log:", err);
    }
  }


  // === ArrayBuffer → Base64 ===
  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  public resolveImageFromContext(): ImageContext | null {
    const editor = this.app.workspace.getActiveViewOfType(MarkdownView)?.editor;
    if (editor) {
      const cursor = editor.getCursor();
      const line = editor.getLine(cursor.line);
      const nextLine = editor.getLine(cursor.line + 1) || "";
      const captionMatch = nextLine.match(/^\*(?!\*)(.+)\*$/);
      const caption = captionMatch ? captionMatch[1] : "";

      // Case 1: Obsidian-style embed
      const embedMatch = line.match(/!\[\[(.*?)\]\]/);
      if (embedMatch) {
        const file = this.app.metadataCache.getFirstLinkpathDest(embedMatch[1], "");
        if (file instanceof TFile) return { file, altText: "", caption };
      }

      // Case 2: Markdown remote image — capture existing alt text
      const remoteMatch = line.match(/!\[(.*?)\]\((https?:\/\/[^\s)]+\.(?:jpg|jpeg|png|gif|webp))\)/i);
      if (remoteMatch) {
        return { url: remoteMatch[2], altText: remoteMatch[1], caption };
      }
    }

    const activeFile = this.app.workspace.getActiveFile();
    if (activeFile && activeFile.extension.match(/(png|jpg|jpeg|gif|webp)$/i)) {
      return { file: activeFile, altText: "", caption: "" };
    }

    return null;
  }


  // === Update metadata (edit mode) ===
  public async updateMetadata(
    picId: string,
    description: string,
    tags: string,
    hidden: boolean,
    altText: string
  ): Promise<void> {
    const body: Record<string, unknown> = {
      description,
      alt_text: altText,
      tags: tags || "",
    };

    if (hidden === undefined || hidden === true) {
      body.hide_from_public = true;
    }

    // For Debugging console.log("Update metadata body:", body);

    const resp = await requestUrl({
      url: `https://api.omg.lol/address/${this.settings.username}/pics/${picId}`,
      method: "PUT",
      headers: {
        Authorization: `Bearer ${this.settings.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (resp.status !== 200) {
      console.error("Update failed response:", resp);
      new Notice("Update failed. See console.");
    } else {
      new Notice("Metadata updated ✅");
    }
  }

  // === Cross-post a pic to Mastodon (uses the account linked on omg.lol) ===
  public async postToMastodon(picId: string): Promise<void> {
    try {
      const resp = await requestUrl({
        url: `https://api.omg.lol/address/${this.settings.username}/pics/${picId}/mastodon`,
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.settings.token}`,
        },
        throw: false,
      });

      if (resp.status !== 200) {
        console.error("Mastodon cross-post failed:", resp);
        new Notice(`Mastodon post failed: ${resp.json?.response?.message || resp.status}`);
        return;
      }

      new Notice("Posted to Mastodon ✅");
    } catch (err) {
      console.error("Mastodon cross-post failed:", err);
      new Notice("Mastodon post failed. See console.");
    }
  }

  // === Remove a cross-posted pic from Mastodon ===
  public async removeFromMastodon(picId: string): Promise<void> {
    try {
      const resp = await requestUrl({
        url: `https://api.omg.lol/address/${this.settings.username}/pics/${picId}/mastodon`,
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${this.settings.token}`,
        },
        throw: false,
      });

      if (resp.status !== 200) {
        console.error("Mastodon removal failed:", resp);
        new Notice(`Mastodon removal failed: ${resp.json?.response?.message || resp.status}`);
        return;
      }

      new Notice("Removed from Mastodon ✅");
    } catch (err) {
      console.error("Mastodon removal failed:", err);
      new Notice("Mastodon removal failed. See console.");
    }
  }

  // === Fetch current metadata for a pic (for editing UI) ===
  public async fetchMetadata(picId: string, quiet = false): Promise<SomePic | null> {
    try {
      const resp = await requestUrl({
        url: `https://api.omg.lol/address/${this.settings.username}/pics/${picId}`,
        method: "GET",
        headers: {
          "Authorization": `Bearer ${this.settings.token}`,
        },
      });

      if (resp.status !== 200) {
        console.error("Failed to fetch metadata:", resp);
        if (!quiet) new Notice("Failed to fetch photo info.");
        return null;
      }

      const data = resp.json?.response?.pic;
      if (!data) {
        console.error("Unexpected API format:", resp.json);
        return null;
      }

      // ✅ Always use API-provided URL if available
      let finalUrl = data.url;
      if (!finalUrl) {
        // Fallback: reconstruct using extension
        let ext = "jpg";
        if (data.exif?.["File Type Extension"]) {
          ext = data.exif["File Type Extension"].toLowerCase();
        } else if (data.mime) {
          ext = (data.mime?.split("/")?.[1] || "jpg").toLowerCase();
        }
        finalUrl = `https://cdn.some.pics/${data.address}/${data.id}.${ext}`;
      }

      return {
        ...data,
        url: finalUrl,
      } as SomePic;
    } catch (err) {
      console.error("Error fetching metadata:", err);
      return null;
    }
  }



  /**
   * The upload button in a picture note: sends the note's description, alt
   * text and flat tags to some.pics. Hide-from-public is left as it is.
   */
  public async publishPicNote(file: TFile) {
    const picId = this.picNotes.idForNote(file);
    if (!picId) return;
    const fromNote = await this.picNotes.readNote(file, picId);
    if (!fromNote) {
      new Notice("Couldn't find this picture's image line in the note.");
      return;
    }
    const current = await this.fetchMetadata(picId);
    if (!current) return;
    await this.updateMetadata(picId, fromNote.description, fromNote.tags.join(", "), !!current.hide_from_public, fromNote.altText);
  }

  /** Rewrites the picture note from some.pics, e.g. after a change on the website. */
  public async reloadPicNote(file: TFile) {
    const picId = this.picNotes.idForNote(file);
    if (!picId) return;
    const pic = await this.fetchMetadata(picId);
    if (!pic) return;
    await this.picNotes.refreshNote(file, pic);
    new Notice("Picture note reloaded from some.pics ✅");
  }

  /** After an edit, brings the picture's note (if any) in line with some.pics. */
  public async refreshPicNote(picId: string) {
    const note = this.picNotes.findNote(picId);
    if (!note) return;
    const pic = await this.fetchMetadata(picId, true);
    if (pic) await this.picNotes.refreshNote(note, pic);
  }

  // === Open the edit modal for an existing some.pics image ===
  public async openEditModal(picId: string) {
    try {
      const existing = await this.fetchMetadata(picId);

      if (!existing) {
        new Notice("Could not fetch photo info for editing.");
        return;
      }

      // debugging console.log("Fetched metadata for edit:", existing);

      if (!("description" in existing) && !("url" in existing)) {
        console.warn("Unexpected metadata format:", existing);
        new Notice("Unexpected photo data format. Check console.");
        return;
      }

      // Opened from the picture note itself: the note is the source for the text fields.
      const note = this.picNotes.findNote(picId);
      const active = this.app.workspace.getActiveFile();
      const fromNote = note && active?.path === note.path ? await this.picNotes.readNote(note, picId) : null;
      if (fromNote) {
        existing.description = fromNote.description;
        existing.alt_text = fromNote.altText;
        existing.tags = fromNote.tags;
      } else if (note) {
        // Flat tags added in the picture note show up here too, so Update sends them to some.pics.
        const tags: string[] = Array.isArray(existing.tags) ? [...existing.tags] : [];
        for (const tag of this.picNotes.flatTags(note)) {
          if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
        }
        existing.tags = tags;
      }

      const modal = new PicUploadModal(
        this.app,
        this,
        null, // no local file when editing
        picId,
        existing
      );
      modal.open();
    } catch (err) {
      console.error("Failed to open edit modal:", err);
      new Notice("Failed to open edit modal. See console for details.");
    }
  }
}
