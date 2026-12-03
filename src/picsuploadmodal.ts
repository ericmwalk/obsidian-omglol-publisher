// picuploadmodal.ts

import { App, Modal, Setting, TFile, Notice } from "obsidian";
import { PicsUploader } from "./picsuploader";

/** What the modal can be opened with: a pic being edited (as some.pics returns it), or prefill for a new upload. */
export interface PicModalData {
  remoteUrl?: string;
  localFile?: File;
  description?: string;
  alt_text?: string;
  tags?: string | string[];
  hide_from_public?: boolean;
  mastodon?: { state?: string } | null;
  url?: string;
}

export class PicUploadModal extends Modal {
  uploader: PicsUploader;
  file: TFile | null;
  picId?: string;

  description: string = "";
  tags: string = "";
  hidden: boolean = false;
  postToMastodon: boolean = false;
  wasOnMastodon: boolean = false;
  altText: string = "";
  previewUrl: string = ""; // for thumbnail
  remoteUrl?: string;
  localFile?: File; // picked from the device, not in the vault
  localPreviewUrl: string = "";


  constructor(
    app: App,
    uploader: PicsUploader,
    file: TFile | null,
    picId?: string,
    existingData?: PicModalData
  ) {
    super(app);
    this.modalEl.addClass("omg-modal");
    this.uploader = uploader;
    this.file = file;
    this.picId = picId;

  // Detect remote upload
  if (existingData?.remoteUrl) {
    this.remoteUrl = existingData.remoteUrl;
  }
  if (existingData?.localFile) {
    this.localFile = existingData.localFile;
  }

    // Prefill if editing
    if (existingData) {
      this.description = existingData.description || "";
      this.tags = Array.isArray(existingData.tags)
        ? existingData.tags.join(", ")
        : (existingData.tags || "");
      this.hidden = !!existingData.hide_from_public;
      this.wasOnMastodon = existingData.mastodon?.state === "posted";
      this.postToMastodon = this.wasOnMastodon;
      this.altText = existingData.alt_text || "";

      // ✅ Use API-provided URL directly
      this.previewUrl = existingData.url || "";
      // Debugging console.log("Preview URL in modal:", this.previewUrl);
    }
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    this.setTitle(this.isUpload ? "Upload image to some.pics" : "Edit some.pics image");
    // Debugging console.log("Preview URL in modal:", this.previewUrl);

    // Thumbnail preview if editing
    if (!this.file && this.previewUrl) {
      contentEl.createEl("img", { attr: { src: this.previewUrl }, cls: "somepics-preview-img" });
    }

    // Show preview for remote upload
    if (this.remoteUrl) {
      contentEl.createEl("img", { attr: { src: this.remoteUrl }, cls: "somepics-preview-img" });
    }

    // Show preview for a photo picked from the device
    if (this.localFile) {
      this.localPreviewUrl ||= URL.createObjectURL(this.localFile);
      contentEl.createEl("img", { attr: { src: this.localPreviewUrl }, cls: "somepics-preview-img" });
    }

    // === Prefilled fields ===
    new Setting(contentEl)
      .setName("Description")
      .addTextArea((text) => {
        text
          .setValue(this.description)
          .onChange((value) => {
            this.description = value;
          });

        text.inputEl.rows = 3;
        text.inputEl.classList.add("somepics-textarea", "somepics-description");
      });

    new Setting(contentEl)
      .setName("Tags")
      .setDesc("Comma separated")
      .addText((text) => {
        text
          .setValue(this.tags)
          .onChange((value) => {
            this.tags = value;
          });

        text.inputEl.classList.add("somepics-textarea");
      });

    new Setting(contentEl)
      .setName("Alt text")
      .addTextArea((text) => {
        text
          .setValue(this.altText)
          .onChange((value) => {
            this.altText = value;
          });

        text.inputEl.rows = 2;
        text.inputEl.classList.add("somepics-textarea", "alt-text-field");
      });

    new Setting(contentEl)
      .setName("Hide from public feed")
      .addToggle((toggle) =>
        toggle.setValue(this.hidden).onChange((value) => {
          this.hidden = value;
        })
      );

    new Setting(contentEl)
      .setName("Post to Mastodon")
      .addToggle((toggle) =>
        toggle.setValue(this.postToMastodon).onChange((value) => {
          this.postToMastodon = value;
        })
      );

    // === Buttons ===
    new Setting(contentEl)
    .addButton((btn) =>
      btn
        .setButtonText(this.isUpload ? "Upload" : "Update")
        .setCta()
        .onClick(async () => {
          try {
            const finalAlt = this.altText;

            // === Perform upload or update ===
            const source = this.remoteUrl ?? this.localFile ?? this.file;
            if (source) {
              await this.uploader.uploadFile(
                source,
                this.description,
                this.hidden,
                finalAlt,
                this.tags,
                this.postToMastodon
              );
            } else if (this.picId) {
              await this.uploader.updateMetadata(
                this.picId,
                this.description,
                this.tags,
                this.hidden,
                finalAlt
              );

              if (this.postToMastodon && !this.wasOnMastodon) {
                await this.uploader.postToMastodon(this.picId);
              } else if (!this.postToMastodon && this.wasOnMastodon) {
                await this.uploader.removeFromMastodon(this.picId);
              }

              await this.uploader.refreshPicNote(this.picId);
            }

            new Notice(this.isUpload ? "Uploaded ✅" : "Updated ✅");
            this.close();
          } catch (err) {
            console.error("Action failed:", err);
            new Notice("Action failed. Check console for details.");
          }
        })
    )
    .addButton((btn) => btn.setButtonText("Cancel").onClick(() => this.close())
      );
  }

  private get isUpload(): boolean {
    return !!(this.file || this.remoteUrl || this.localFile);
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
    if (this.localPreviewUrl) URL.revokeObjectURL(this.localPreviewUrl);
  }
}
