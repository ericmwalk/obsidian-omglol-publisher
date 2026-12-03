// ======= Wordwrap (wordwrap.lol) =======
//
// Posts a note as a Wordwrap entry and keeps it in sync. A posted note gets:
//   wordwrap: 2026-11-26_093015                         (the entry id)
//   wordwrap_url: https://wordwrap.lol/you/2026-11-26_093015
//   wordwrap_status: draft | published
//   wordwrap_mastodon: https://…                        (only if the API returns a link)
//
// API: https://api.omg.lol/#wordwrap. Uses the Wordwrap-only key from settings
// when there is one (it can't touch anything else on the account), otherwise
// the omg.lol API key. Wordwrap posts to Mastodon itself; we only send yes/no.

import { errorMessage } from "./errors";
import { App, ButtonComponent, Modal, Notice, Setting, TFile, requestUrl } from "obsidian";
import { CombinedSettings } from "./types";
import { OmglolPublish } from "./main";

export interface WordwrapEntry {
  address: string;
  entry: string;
  url: string;
  published: boolean;
  text: string;
  font: string;
  allow_replies: boolean;
  reply_to: string | null;
  mastodon: unknown;
}

export interface WordwrapChoices {
  published: boolean;
  allowReplies: boolean;
  font: string;
  mastodon: boolean;
}

type Fields = Partial<{ text: string; published: boolean; allow_replies: boolean; font: string; mastodon: boolean }>;

export class WordwrapPublisher {
  constructor(
    private app: App,
    private settings: CombinedSettings,
    private plugin: OmglolPublish
  ) {
    this.addCommands();
  }

  private addCommands() {
    this.plugin.addCommand({
      id: "post-note-to-wordwrap",
      name: "Post this note to Wordwrap",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
        // Already on omg.lol as something else (or on Wordwrap): Update handles it.
        if (fm?.wordwrap || fm?.statuslog || fm?.entry || fm?.paste_id || fm?.somepics || fm?.type) return false;
        if (!checking && !this.plugin.stillPosting(file)) void this.postNote(file);
        return true;
      },
    });

    this.plugin.addCommand({
      id: "update-wordwrap",
      name: "Update Wordwrap entry from this note",
      checkCallback: (checking) => this.withEntry(checking, (file, id) => this.updateText(file, id)),
    });

    this.plugin.addCommand({
      id: "publish-wordwrap",
      name: "Publish this Wordwrap draft",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || this.statusOf(file) === "published") return false;
        return this.withEntry(checking, (f, id) => this.setPublished(f, id, true));
      },
    });

    this.plugin.addCommand({
      id: "unpublish-wordwrap",
      name: "Unpublish this Wordwrap entry (back to draft)",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || this.statusOf(file) !== "published") return false;
        return this.withEntry(checking, (f, id) => this.setPublished(f, id, false));
      },
    });

    this.plugin.addCommand({
      id: "delete-wordwrap",
      name: "Delete this entry from Wordwrap",
      checkCallback: (checking) => this.withEntry(checking, (file, id) => this.deleteEntry(file, id)),
    });
  }

  /** Runs `action` for the open note's Wordwrap entry; false when it has none. */
  private withEntry(checking: boolean, action: (file: TFile, id: string) => Promise<void>): boolean {
    const file = this.app.workspace.getActiveFile();
    const id = file ? this.entryIdForNote(file) : null;
    if (!file || !id) return false;
    if (!checking && !this.plugin.stillPosting(file)) void action(file, id);
    return true;
  }

  public entryIdForNote(file: TFile): string | null {
    const id = String(this.app.metadataCache.getFileCache(file)?.frontmatter?.wordwrap ?? "").trim();
    return /^[\w-]+$/.test(id) ? id : null;
  }

  private statusOf(file: TFile): string {
    return String(this.app.metadataCache.getFileCache(file)?.frontmatter?.wordwrap_status ?? "");
  }

  // ===== Posting =====

  private async postNote(file: TFile) {
    const text = await this.noteText(file);
    if (text === null) return;

    const choices = await new Promise<WordwrapChoices | null>((resolve) => {
      new WordwrapPostModal(this.app, text, {
        published: false,
        allowReplies: true,
        font: this.settings.wordwrapFont ?? "",
        mastodon: this.settings.wordwrapMastodon ?? false,
      }, resolve).open();
    });
    if (!choices) return;

    const fields: Fields = { text, published: choices.published, allow_replies: choices.allowReplies };
    if (choices.font.trim()) fields.font = choices.font.trim();
    // Only meaningful when publishing; for a draft it's sent when it's published.
    if (choices.published) fields.mastodon = choices.mastodon;

    await this.busy(file, async () => {
      const entry = await this.request("POST", "", fields);
      await this.saveEntry(file, entry);
      new Notice(entry.published ? "✅ Published to Wordwrap." : "✅ Saved to Wordwrap as a draft.");
    });
  }

  private async updateText(file: TFile, id: string) {
    const text = await this.noteText(file);
    if (text === null) return;
    await this.busy(file, async () => {
      const entry = await this.request("PATCH", id, { text });
      await this.saveEntry(file, entry);
      new Notice("✅ Wordwrap entry updated.");
    });
  }

  private async setPublished(file: TFile, id: string, published: boolean) {
    const fields: Fields = { published };
    if (published) fields.mastodon = this.settings.wordwrapMastodon ?? false;
    await this.busy(file, async () => {
      const entry = await this.request("PATCH", id, fields);
      await this.saveEntry(file, entry);
      new Notice(published ? "✅ Published to Wordwrap." : "✅ Wordwrap entry is a draft again.");
    });
  }

  private async deleteEntry(file: TFile, id: string) {
    const ok = await confirm(
      this.app,
      "Delete from Wordwrap?",
      "This permanently deletes the entry on Wordwrap, and its Mastodon post if it has one. Your note stays; only its wordwrap fields are removed."
    );
    if (!ok) return;
    await this.busy(file, async () => {
      await this.request("DELETE", id);
      await this.app.fileManager.processFrontMatter(file, (fm) => {
        delete fm.wordwrap;
        delete fm.wordwrap_url;
        delete fm.wordwrap_status;
        delete fm.wordwrap_mastodon;
      });
      new Notice("🗑️ Deleted from Wordwrap.");
    });
  }

  /** The note's text without frontmatter, or null (with a notice) if it can't be posted. */
  private async noteText(file: TFile): Promise<string | null> {
    const content = await this.app.vault.read(file);
    const text = content.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
    if (!text) {
      new Notice("This note has no text to post.");
      return null;
    }
    const embeds = [...text.matchAll(/!\[\[([^\]]+)\]\]/g)].map((m) => m[1]);
    if (embeds.length > 0) {
      new Notice(`Upload the images first (to some.pics); Wordwrap can only show pictures that are online: ${embeds.join(", ")}`, 10000);
      return null;
    }
    return text;
  }

  private async saveEntry(file: TFile, entry: WordwrapEntry) {
    const mastodon = mastodonLink(entry.mastodon);
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      fm.wordwrap = entry.entry;
      if (entry.url) fm.wordwrap_url = entry.url;
      fm.wordwrap_status = entry.published ? "published" : "draft";
      if (mastodon) fm.wordwrap_mastodon = mastodon;
      else if (entry.published === false) delete fm.wordwrap_mastodon;
    });
  }

  private async busy(file: TFile, work: () => Promise<void>) {
    this.plugin.postingNotes.add(file);
    try {
      await work();
    } catch (error) {
      console.error("Wordwrap:", error);
      new Notice(`❌ Wordwrap: ${errorMessage(error)}`, 10000);
    } finally {
      this.plugin.postingNotes.delete(file);
    }
  }

  // ===== API =====

  private get endpoint(): string {
    const address = encodeURIComponent(this.settings.username.trim());
    return this.settings.wordwrapToken?.trim()
      ? `https://wordwrap.lol/_/api/address/${address}/entries`
      : `https://api.omg.lol/address/${address}/wordwrap/entries`;
  }

  private async request(method: "POST" | "PATCH" | "DELETE", id: string, fields?: Fields): Promise<WordwrapEntry> {
    if (!this.settings.username.trim()) throw new Error("set your omg.lol username in settings first");
    const token = this.settings.wordwrapToken?.trim() || this.settings.token;
    const resp = await requestUrl({
      method,
      url: id ? `${this.endpoint}/${encodeURIComponent(id)}` : this.endpoint,
      headers: { Authorization: `Bearer ${token}`, ...(fields ? { "Content-Type": "application/json" } : {}) },
      body: fields ? JSON.stringify(fields) : undefined,
      throw: false,
    });

    let json: WordwrapResponse | null = null;
    try {
      json = resp.json as WordwrapResponse;
    } catch {
      // not JSON
    }
    if (resp.status >= 400 || json?.request?.success === false) {
      const message = json?.response?.message ?? `request failed (${resp.status})`;
      throw new Error(String(message).replace(/<[^>]+>/g, ""));
    }
    // DELETE returns only a message.
    return json?.response?.entry as WordwrapEntry;
  }
}

/** The parts of an omg.lol API reply this file reads. */
interface WordwrapResponse {
  request?: { success?: boolean };
  response?: { message?: string; entry?: WordwrapEntry };
}

/**
 * The Mastodon post's link from an entry, if the API gives one. The docs only
 * show `mastodon: null`, so accept a plain URL or an object with a url.
 */
function mastodonLink(value: unknown): string | null {
  if (typeof value === "string") return /^https?:\/\//.test(value) ? value : null;
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    for (const key of ["url", "uri", "link"]) {
      const link = v[key];
      if (typeof link === "string" && /^https?:\/\//.test(link)) return link;
    }
  }
  return null;
}

function confirm(app: App, title: string, message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const modal = new Modal(app);
    modal.modalEl.addClass("omg-modal");
    modal.titleEl.setText(title);
    modal.contentEl.createEl("p", { text: message });
    let proceed = false;
    modal.onClose = () => resolve(proceed);
    const row = modal.contentEl.createDiv({ cls: "modal-button-container" });
    new ButtonComponent(row).setButtonText("Cancel").onClick(() => modal.close());
    new ButtonComponent(row)
      .setButtonText("Delete")
      .setWarning()
      .onClick(() => {
        proceed = true;
        modal.close();
      });
    modal.open();
  });
}

class WordwrapPostModal extends Modal {
  private choices: WordwrapChoices;
  private submitted = false;

  constructor(
    app: App,
    private text: string,
    defaults: WordwrapChoices,
    private resolve: (choices: WordwrapChoices | null) => void
  ) {
    super(app);
    this.modalEl.addClass("omg-modal");
    this.choices = { ...defaults };
  }

  onOpen() {
    const { contentEl } = this;
    this.setTitle("Post this note to Wordwrap");
    const preview = this.text.length > 280 ? this.text.slice(0, 280) + "…" : this.text;
    contentEl.createEl("p", { text: preview, cls: "status-note-preview" });

    let mastodonSetting: Setting;
    new Setting(contentEl)
      .setName("Publish now")
      .setDesc("Off saves it as a draft that only you can see")
      .addToggle((t) =>
        t.setValue(this.choices.published).onChange((v) => {
          this.choices.published = v;
          mastodonSetting.settingEl.toggle(v);
        })
      );
    new Setting(contentEl)
      .setName("Allow replies")
      .addToggle((t) => t.setValue(this.choices.allowReplies).onChange((v) => (this.choices.allowReplies = v)));
    new Setting(contentEl)
      .setName("Font")
      .setDesc("One of your Wordwrap fonts; blank uses your default")
      .addText((t) => t.setValue(this.choices.font).onChange((v) => (this.choices.font = v)));
    mastodonSetting = new Setting(contentEl)
      .setName("Share to Mastodon")
      .setDesc("Wordwrap posts it, if Mastodon is connected in Wordwrap's settings")
      .addToggle((t) => t.setValue(this.choices.mastodon).onChange((v) => (this.choices.mastodon = v)));
    mastodonSetting.settingEl.toggle(this.choices.published);

    new ButtonComponent(contentEl)
      .setButtonText("Post")
      .setCta()
      .onClick(() => {
        this.submitted = true;
        this.close();
      });
  }

  onClose() {
    this.contentEl.empty();
    this.resolve(this.submitted ? this.choices : null);
  }
}
