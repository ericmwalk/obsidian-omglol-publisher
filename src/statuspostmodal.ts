import { App, Modal, Notice, ButtonComponent, Setting } from "obsidian";
import { OmglolPublish } from "./main";
import { StatusPosterSettings } from "./types";

export interface StatusPostChoices {
  shareToMastodon: boolean;
  // Also make it a weblog post. Mastodon then gets the weblog post, not the status.
  toWeblog: boolean;
}

export class StatusPostModal extends Modal {
  statusText: string = "";
  onSubmit: (status: string, choices: StatusPostChoices) => void;

  private settings: StatusPosterSettings;
  private choices: StatusPostChoices;
  private weblogAvailable: boolean;

  constructor(
    app: App,
    public plugin: OmglolPublish,
    settings: StatusPosterSettings,
    onSubmit: (status: string, choices: StatusPostChoices) => void,
    defaults: StatusPostChoices,
    weblogAvailable: boolean,
    // Posting a note: its text is shown instead of a text box.
    private noteText?: string
  ) {
    super(app);
    this.modalEl.addClass("omg-modal");
    this.plugin = plugin;
    this.settings = settings;
    this.onSubmit = onSubmit;
    this.choices = { ...defaults };
    this.weblogAvailable = weblogAvailable;
  }

  onOpen() {
    const { contentEl } = this;

    if (this.noteText !== undefined) {
      this.setTitle("Post this note to status.lol");
      this.statusText = this.noteText;
      const preview = this.noteText.length > 280 ? this.noteText.slice(0, 280) + "…" : this.noteText;
      contentEl.createEl("p", { text: preview, cls: "status-note-preview" });
    } else {
      this.setTitle("Post to status.lol");

      const textarea = contentEl.createEl("textarea", { cls: "status-input" });
      textarea.rows = 4;

      textarea.addEventListener("input", () => {
        this.statusText = textarea.value;
      });

      textarea.addEventListener("keydown", (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          this.submit();
        }
      });

      window.setTimeout(() => textarea.focus(), 100);
    }

    if (this.weblogAvailable) {
      new Setting(contentEl)
        .setName("Also post to weblog")
        .setDesc("Mastodon then gets the weblog post instead of the status")
        .addToggle((toggle) =>
          toggle.setValue(this.choices.toWeblog).onChange((val) => {
            this.choices.toWeblog = val;
          })
        );
    }

    new Setting(contentEl)
      .setName("Share to Mastodon")
      .addToggle((toggle) =>
        toggle.setValue(this.choices.shareToMastodon).onChange((val) => {
          this.choices.shareToMastodon = val;
        })
      );

    new ButtonComponent(contentEl)
      .setButtonText("Post")
      .setCta()
      .onClick(() => this.submit());
  }

  submit() {
    const text = this.statusText.trim();
    if (!text) {
      new Notice("Please enter a status.");
      return;
    }
    this.onSubmit(text, { ...this.choices, toWeblog: this.weblogAvailable && this.choices.toWeblog });
    this.close();
  }

  onClose() {
    this.contentEl.empty();
  }
}
