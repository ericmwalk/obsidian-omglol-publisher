import { App, ButtonComponent, Modal, Notice, TFile, requestUrl, moment as obsidianMoment, normalizePath } from "obsidian";
import { CombinedSettings } from "./types";
import { OmglolPublish } from "./main";
import GraphemeSplitter from "grapheme-splitter";
import { getDailyNote, createDailyNote, getAllDailyNotes } from "obsidian-daily-notes-interface";
import { StatusPostChoices, StatusPostModal } from "./statuspostmodal";

// Obsidian bundles moment and exports the value, but its type loses its call
// signature through the re-export — cast back to the real (type-only) shape.
const moment = obsidianMoment as unknown as typeof import("moment");


export class StatusPublisher {
  constructor(
    private app: App,
    private settings: CombinedSettings,
    private plugin: OmglolPublish
  ) {
    if (this.settings.enableStatusPoster !== false) {
      this.addCommand();
    }
  }

  private addCommand() {
    this.plugin.addCommand({
      id: "post-status-lol",
      name: "Post to status.lol",
      callback: () => this.showStatusModal(),
    });

    this.plugin.addCommand({
      id: "update-status-lol",
      name: "Update status on status.lol from this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !this.statusIdForNote(file)) return false;
        if (!checking) void this.updateStatusFromNote(file);
        return true;
      },
    });

    // For a note that isn't on omg.lol yet; after posting, the Update button takes over.
    this.plugin.addCommand({
      id: "post-note-to-status-lol",
      name: "Post this note to status.lol",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
        if (fm?.statuslog || fm?.entry || fm?.paste_id || fm?.somepics || fm?.wordwrap || fm?.type) return false;
        if (!checking && !this.plugin.stillPosting(file)) void this.postNoteAsStatus(file);
        return true;
      },
    });
  }

  /**
   * Posts a note that's already written as a new status, the same way the status
   * window does. Pictures have to be uploaded first (status.lol can't take files),
   * and a title or an opening heading gets a warning.
   */
  private async postNoteAsStatus(file: TFile) {
    const content = await this.app.vault.read(file);
    const body = content.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
    if (!body) {
      new Notice("This note has no text to post.");
      return;
    }

    const embeds = [...body.matchAll(/!\[\[([^\]]+)\]\]/g)].map((m) => m[1]);
    if (embeds.length > 0) {
      new Notice(`Upload the images first (to some.pics); status.lol can only show pictures that are online: ${embeds.join(", ")}`, 10000);
      return;
    }

    const warnings: string[] = [];
    const title = String(this.app.metadataCache.getFileCache(file)?.frontmatter?.title ?? "").trim();
    if (title) warnings.push(`This note has a title ("${title}"). Statuses don't have titles, so it will be removed.`);
    if (/^#{1,6}\s/.test(body)) warnings.push("The note starts with a heading, which will show large in the status.");
    if (warnings.length > 0 && !(await this.confirmWarnings(warnings))) return;

    const weblogAvailable = Boolean(this.settings.enableWeblog && this.plugin.weblogPublisher);
    new StatusPostModal(
      this.app,
      this.plugin,
      this.settings,
      (status: string, choices: StatusPostChoices) => {
        void this.postStatus(status, choices, file);
      },
      {
        shareToMastodon: !(this.settings.skip_mastodon_post ?? true),
        toWeblog: weblogAvailable && (this.settings.statusToWeblog ?? false),
      },
      weblogAvailable,
      body
    ).open();
  }

  private confirmWarnings(warnings: string[]): Promise<boolean> {
    return new Promise((resolve) => {
      const modal = new Modal(this.app);
      modal.modalEl.addClass("omg-modal");
      modal.titleEl.setText("Post this note to status.lol?");
      for (const warning of warnings) modal.contentEl.createEl("p", { text: warning });

      // Closing with Esc or the X counts as cancel
      let proceed = false;
      modal.onClose = () => resolve(proceed);
      const buttonRow = modal.contentEl.createDiv({ cls: "modal-button-container" });
      new ButtonComponent(buttonRow).setButtonText("Cancel").onClick(() => modal.close());
      new ButtonComponent(buttonRow)
        .setButtonText("Continue")
        .setCta()
        .onClick(() => { proceed = true; modal.close(); });
      modal.open();
    });
  }

  /** A posted note that isn't on the weblog: marked as a status note, like createStatusNote's. */
  private async markNoteAsStatus(file: TFile, url: string) {
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      const tags: unknown[] = Array.isArray(fm.tags)
        ? fm.tags
        : typeof fm.tags === "string" ? fm.tags.split(",").map((t: string) => t.trim()).filter(Boolean) : [];
      if (!tags.some((t) => String(t).replace(/^#/, "").toLowerCase() === "status")) tags.unshift("Status");
      delete fm.title;
      fm.date = moment().format("YYYY-MM-DD HH:mm");
      fm.tags = tags;
      fm.statuslog = url;
    });
  }

  /** The status.lol id from a note's statuslog: link (…/<id>), if it has one. */
  public statusIdForNote(file: TFile): string | null {
    const link = String(this.app.metadataCache.getFileCache(file)?.frontmatter?.statuslog ?? "").trim();
    const match = /^https?:\/\/\S+\/([0-9a-f]{8,})\/?$/i.exec(link);
    return match ? match[1] : null;
  }

  /**
   * Sends a status note's text and emoji to its status on status.lol. When the note is
   * also a published weblog post, that's republished too, so both update from one click.
   * Never shares to Mastodon; the toot stays as first posted.
   */
  public async updateStatusFromNote(file: TFile) {
    const id = this.statusIdForNote(file);
    if (!id || this.plugin.stillPosting(file)) return;
    const content = await this.app.vault.read(file);
    const body = content.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
    if (!body) {
      new Notice("This status note has no text to send.");
      return;
    }

    const payload = { ...JSON.parse(this.getDataToPost(body, true)), id };
    try {
      await requestUrl({
        url: `https://api.omg.lol/address/${this.settings.username}/statuses/`,
        method: "PATCH",
        body: JSON.stringify(payload),
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + this.settings.token,
        },
      });
      new Notice("🔁 Status updated on status.lol.");
    } catch (error) {
      console.error("Status update failed:", error);
      new Notice(`❌ Couldn't update the status on status.lol: ${error instanceof Error ? error.message : error}`);
      return;
    }

    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    const weblog = this.plugin.weblogPublisher;
    if (weblog && fm?.entry && String(fm.status ?? "").toLowerCase() === "published") {
      await weblog.publishFile(file);
    }
  }

  public showStatusModal() {
    if (!this.settings.enableStatusPoster) {
      new Notice("Status.lol posting is disabled in settings.");
      return;
    }

    const weblogAvailable = Boolean(this.settings.enableWeblog && this.plugin.weblogPublisher);
    new StatusPostModal(
      this.app,
      this.plugin,
      this.settings,
      (status: string, choices: StatusPostChoices) => {
        void this.postStatus(status, choices);
      },
      {
        shareToMastodon: !(this.settings.skip_mastodon_post ?? true),
        toWeblog: weblogAvailable && (this.settings.statusToWeblog ?? false),
      },
      weblogAvailable
    ).open();
  }

  /** With `existing`, that note is the status's note (and weblog post) instead of a new one. */
  private async postStatus(text: string, choices: StatusPostChoices, existing?: TFile) {
    const weblog = choices.toWeblog ? this.plugin.weblogPublisher : null;
    // With a weblog post, Mastodon gets the weblog post and status.lol never cross-posts.
    // If Mastodon isn't set up in the publisher, status.lol does it as before.
    const tootFromWeblog = Boolean(weblog && choices.shareToMastodon && weblog.mastodonReady);
    if (weblog && choices.shareToMastodon && !weblog.mastodonReady) {
      new Notice("Mastodon isn't set up for weblog posts, so status.lol will share it instead.");
    }
    const skipMastodon = !choices.shareToMastodon || tootFromWeblog;
    if (existing) this.plugin.postingNotes.add(existing);
    let post: { file: TFile; link: string } | null = null;

    try {
      // The weblog post (and its toot) goes first, so status.lol's Respond link
      // can point at the same toot, or at the post when it wasn't tooted.
      post = weblog ? await weblog.publishStatusPost(text, tootFromWeblog, existing) : null;
      const payload = this.getDataToPost(text, skipMastodon, post?.link);

      const res = await requestUrl({
        url: `https://api.omg.lol/address/${this.settings.username}/statuses/`,
        method: "POST",
        body: payload,
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + this.settings.token,
        },
      });

      const response = res.json.response;
      new Notice("🎉 Published!");

      // The weblog post's note links back to the status, like a status's own note does.
      if (post && response.url) {
        await this.app.fileManager.processFrontMatter(post.file, (fm) => { fm.statuslog = response.url; });
      }
      // Not on the weblog: the status can still get a note of its own.
      let note: TFile | null = null;
      if (!post && existing) {
        await this.markNoteAsStatus(existing, response.url);
        note = existing;
      } else if (!post) {
        note = await this.createStatusNote(text, response.url);
      }

      if (this.settings.saveToNote && this.settings.logNotePath) {
        await this.appendToNote(this.settings.logNotePath, text, response.url, post?.file ?? note);
      }

      if (this.settings.alsoLogToDaily) {
        const daily =
          getDailyNote(moment(), getAllDailyNotes()) ?? (await createDailyNote(moment()));
        await this.appendToNote(daily.path.replace(/\.md$/, ""), text, response.url, post?.file ?? note);
      }
    } catch (error) {
      console.error("Post failed:", error);
      if (existing) {
        new Notice(`❌ Couldn't post to status.lol: ${error instanceof Error ? error.message : error}`);
        return;
      }
      new Notice("Failed to post. Saving locally.");
      const fallbackPath = `Failed Status - ${moment().format("YYYY-MM-DD HH-mm")}-${Math.floor(
        Math.random() * 1000
      )}`;
      await this.app.vault.create(fallbackPath + ".md", `Failed to post:\n\n${text}`);
    } finally {
      if (existing) this.plugin.postingNotes.delete(existing);
      if (post) this.plugin.postingNotes.delete(post.file);
    }
  }

  private getDataToPost(text: string, skipMastodon: boolean, externalUrl?: string): string {
    const trimmed = text.trim();
    const splitter = new GraphemeSplitter();
    const graphemes = splitter.splitGraphemes(trimmed);

    const emojiGraphemes: string[] = [];
    for (const g of graphemes) {
      if (/\p{Extended_Pictographic}/u.test(g) || g === "\u200d") {
        emojiGraphemes.push(g);
      } else {
        break;
      }
    }

    const hasEmoji = emojiGraphemes.length > 0;
    const emoji = hasEmoji ? emojiGraphemes.join("") : this.settings.default_emoji;
    const content = hasEmoji ? trimmed.slice(emoji.length).trim() : trimmed;

    return JSON.stringify({
      content,
      emoji,
      skip_mastodon_post: skipMastodon,
      ...(externalUrl ? { external_url: externalUrl } : {}),
    });
  }

  /**
   * With "Create a note for each status" on, saves a status that isn't going to the
   * weblog as its own note. It has statuslog: instead of status: published, so it's
   * never taken for a weblog post.
   */
  private async createStatusNote(text: string, url: string): Promise<TFile | null> {
    const base = this.settings.createStatusNotes ? this.settings.statusFolder?.trim() : "";
    if (!base) return null;
    const now = moment();
    const layout = this.settings.statusFolderLayout ?? "month";
    const folder = normalizePath(
      layout === "none" ? base : layout === "year" ? `${base}/${now.format("YYYY")}` : `${base}/${now.format("YYYY/MM")}`
    );
    // Named like weblog posts: the date and the first few words.
    const words = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().match(/[a-z0-9]+/g) ?? [];
    const slug = words.slice(0, 5).join("-") || now.format("HHmm");
    let path = normalizePath(`${folder}/${now.format("YYYY-MM-DD")}_${slug}.md`);
    for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) {
      path = normalizePath(`${folder}/${now.format("YYYY-MM-DD")}_${slug}-${n}.md`);
    }
    try {
      await this.ensureFolderExists(path);
      return await this.app.vault.create(
        path,
        `---\ndate: ${now.format("YYYY-MM-DD HH:mm")}\ntags:\n  - Status\nstatuslog: ${url}\n---\n${text.trim()}\n`
      );
    } catch (error) {
      console.error("Couldn't create the status note:", error);
      new Notice("Status posted, but its note couldn't be created.");
      return null;
    }
  }

  private async appendToNote(notePath: string, status: string, url: string, post: TFile | null = null) {
    const fullPath = `${notePath}.md`;
    const timestamp = moment().format("YYYY-MM-DD HH:mm");
    const safeStatus = status.replace(/[[\]]/g, "\\$&").replace(/\n+/g, " / ");
    // The status's note (the weblog post, or its own note) goes on the next line;
    // Daily Sweep keeps it in the same entry.
    const postLine = post ? `\n✍️ [[${post.basename}]]` : "";
    const content = `\n- **${timestamp}**: (*[Link to status.lol](${url || "#"})*) - ${safeStatus}${postLine}`;

    await this.ensureFolderExists(fullPath);

    const file = this.app.vault.getAbstractFileByPath(fullPath);
    if (file instanceof TFile) {
      await this.app.vault.append(file, content);
    } else {
      await this.app.vault.create(fullPath, content);
    }
  }
  private async ensureFolderExists(path: string) {
    const normalized = normalizePath(path);
    const folderPath = normalized.split("/").slice(0, -1).join("/");
    if (!folderPath) return;

    if (!this.app.vault.getAbstractFileByPath(folderPath)) {
      await this.app.vault.createFolder(folderPath);
    }
  }

}
