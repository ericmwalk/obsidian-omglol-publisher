// Shows the toot before it goes out: editable text with a character count,
// which images to attach, and who can see it.

import { App, ButtonComponent, Modal, Notice, Setting } from "obsidian";
import { MAX_TOOT_IMAGES, MastodonPoster, TootDraft, TootImage } from "./mastodonposter";
import { MastodonVisibility } from "./types";

// "skip" = don't post this one and don't ask again; null = closed, ask next time.
export type MastodonModalResult = { url: string } | "skip" | null;

export class MastodonPostModal extends Modal {
  private result: MastodonModalResult = null;
  private text: string;
  private visibility: MastodonVisibility;
  private images: TootImage[];
  private selected: Set<TootImage>;
  private maxCharacters = 500;
  private idempotencyKey = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  private counterEl!: HTMLElement;
  private postButton!: ButtonComponent;
  private posting = false;

  constructor(
    app: App,
    private poster: MastodonPoster,
    draft: TootDraft,
    private onDone: (result: MastodonModalResult) => void
  ) {
    super(app);
    this.modalEl.addClass("omg-modal");
    this.text = draft.text;
    this.visibility = draft.visibility;
    this.images = draft.images;
    this.selected = new Set(draft.images.slice(0, MAX_TOOT_IMAGES));
  }

  onOpen() {
    const { contentEl } = this;
    this.modalEl.addClass("omg-mastodon-modal");
    this.titleEl.setText("Post to Mastodon");

    const textarea = contentEl.createEl("textarea", { cls: "somepics-textarea omg-mastodon-text" });
    textarea.value = this.text;
    textarea.rows = 6;
    textarea.addEventListener("input", () => {
      this.text = textarea.value;
      this.update();
    });
    this.counterEl = contentEl.createDiv({ cls: "omg-mastodon-counter" });

    if (this.images.length > 0) {
      contentEl.createEl("p", {
        cls: "setting-item-description",
        text: `Images to attach (up to ${MAX_TOOT_IMAGES}):`,
      });
      const grid = contentEl.createDiv({ cls: "omg-mastodon-images" });
      const boxes: HTMLInputElement[] = [];
      for (const image of this.images) {
        const label = grid.createEl("label", { cls: "omg-mastodon-image" });
        const box = label.createEl("input", { type: "checkbox" });
        box.checked = this.selected.has(image);
        label.createEl("img", { attr: { src: image.url, alt: image.alt, title: image.alt || "No alt text" } });
        if (!image.alt) label.createDiv({ cls: "omg-mastodon-noalt", text: "No alt text" });
        box.addEventListener("change", () => {
          if (box.checked) this.selected.add(image);
          else this.selected.delete(image);
          this.updateBoxes(boxes);
        });
        boxes.push(box);
      }
      this.updateBoxes(boxes);
    }

    new Setting(contentEl).setName("Visibility").addDropdown((dropdown) =>
      dropdown
        .addOptions({ public: "Public", unlisted: "Unlisted", private: "Followers only" })
        .setValue(this.visibility)
        .onChange((value) => (this.visibility = value as MastodonVisibility))
    );

    const buttons = contentEl.createDiv({ cls: "modal-button-container" });
    new ButtonComponent(buttons)
      .setButtonText("Skip")
      .setTooltip("Don't post this one to Mastodon, and don't ask again")
      .onClick(() => {
        this.result = "skip";
        this.close();
      });
    this.postButton = new ButtonComponent(buttons)
      .setButtonText("Post")
      .setCta()
      .onClick(() => void this.submit());

    this.update();
    void this.poster.maxCharacters().then((max) => {
      this.maxCharacters = max;
      this.update();
    });
    window.setTimeout(() => textarea.focus(), 50);
  }

  /** Keeps at most MAX_TOOT_IMAGES ticked by disabling the rest. */
  private updateBoxes(boxes: HTMLInputElement[]) {
    const full = this.selected.size >= MAX_TOOT_IMAGES;
    for (const box of boxes) box.disabled = full && !box.checked;
  }

  private update() {
    const count = this.poster.countCharacters(this.text);
    const over = count > this.maxCharacters;
    this.counterEl.setText(`${count} / ${this.maxCharacters}`);
    this.counterEl.toggleClass("is-over", over);
    this.postButton?.setDisabled(this.posting || over || this.text.trim() === "");
  }

  private async submit() {
    if (this.posting) return;
    this.posting = true;
    this.postButton.setButtonText("Posting…");
    this.update();
    try {
      const images = this.images.filter((image) => this.selected.has(image));
      const url = await this.poster.post(
        { text: this.text.trim(), images, visibility: this.visibility },
        this.idempotencyKey
      );
      this.result = { url };
      this.close();
    } catch (error) {
      console.error("Mastodon post failed:", error);
      new Notice(`❌ ${error instanceof Error ? error.message : "Couldn't post to Mastodon."}`, 8000);
      this.posting = false;
      this.postButton.setButtonText("Post");
      this.update();
    }
  }

  onClose() {
    this.contentEl.empty();
    this.onDone(this.result);
  }
}
