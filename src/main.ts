// ======= Initialization and Processing ======= 

import { Plugin, Notice, MarkdownView, TFile } from "obsidian";
import { CombinedSettings, DEFAULT_SETTINGS } from "./types";
import { SettingsTab } from "./settingstab";
import { WeblogPublisher } from "./weblogpublisher";
import { StatusPublisher } from "./statuspublisher";
import { PicsUploader } from "./picsuploader";
import { PasteBinPublisher } from "./pastebinpublisher";
import { PicUploadModal } from "./picsuploadmodal";
import { WeblogTemplatePublisher } from "./weblogtemplatepublisher";
import { WeblogConfigurationPublisher } from "./weblogconfigurationpublisher";
import { ProfileWebPublisher } from "./profilewebpublisher";
import { StatusBioPublisher } from "./statusbiopublisher";
import { NowPagePublisher } from "./nowpagepublisher";
import { PicNotes } from "./picnotes";
import { UpdateButton } from "./updatebutton";
import { WordwrapPublisher } from "./wordwrappublisher";


export default class OmglolPublish extends Plugin {
  settings: CombinedSettings;
  dailyPluginAvailable: boolean = false;
  statusPublisher: StatusPublisher | null = null;
  weblogPublisher: WeblogPublisher | null = null;
  picsUploader: PicsUploader | null = null;
  pastebinPublisher: PasteBinPublisher | null = null;
  // Notes still being posted (weblog post, toot, status). Publishing one again before
  // that finishes would miss its mastodon: link and offer a second toot.
  postingNotes = new Set<TFile>();

  /** True (with a notice) while the note is still being posted. */
  stillPosting(file: TFile): boolean {
    if (!this.postingNotes.has(file)) return false;
    new Notice("⏳ Still posting this note. Try again once it's done.");
    return true;
  }

  async onload() {
    await this.loadSettings();

    const internalApp = this.app as unknown as {
      internalPlugins?: { getPluginById(id: string): { enabled?: boolean } | null };
      plugins?: { enabledPlugins?: Set<string> };
    };
    this.dailyPluginAvailable =
      internalApp.internalPlugins?.getPluginById("daily-notes")?.enabled === true ||
      internalApp.plugins?.enabledPlugins?.has("periodic-notes") === true;

    // === Status.lol ===
    if (this.settings.enableStatusPoster) {
      this.statusPublisher = new StatusPublisher(this.app, this.settings, this);
      // On a status's note (it has statuslog:), the button sends the note's changes instead.
      this.addRibbonIcon("megaphone", "Post to status.lol", () => {
        const active = this.app.workspace.getActiveFile();
        if (active && this.statusPublisher?.statusIdForNote(active)) {
          void this.statusPublisher.updateStatusFromNote(active);
          return;
        }
        void this.statusPublisher?.showStatusModal();
      });
    }
    // === Status.lol Bio ===
    if (this.settings.enableStatusPoster) {
      new StatusBioPublisher(this.app, this.settings, this);
    }


    // === Weblog.lol ===
    if (this.settings.enableWeblog) {
      this.weblogPublisher = new WeblogPublisher(this.app, this.settings, this);
      this.addRibbonIcon("send", "Publish to omg.lol weblog", () => {
        void this.weblogPublisher?.publishCurrentNote?.();
      });
    }

    // === this is for batch uploading to weblog ===
    this.addCommand({
      id: "batch-publish-weblog",
      name: "Batch publish to weblog",
      callback: async () => {
      const publisher = new WeblogPublisher(this.app, this.settings, this);
        await publisher.batchPublish();
      },
    });
    
    // === Weblog Templates ===
    if (this.settings.enableWeblog) {
      new WeblogTemplatePublisher(this.app, this.settings, this);
      new WeblogConfigurationPublisher(this.app, this.settings, this)
    }

    // === Profile/Web Page Publisher ===
    new ProfileWebPublisher(this.app, this.settings, this);

    // === Now Page Publisher ===
    new NowPagePublisher(this.app, this.settings, this);

    // === Update on omg.lol: one button that updates the open note, whatever it is ===
    new UpdateButton(this.app, this);


    // === Wordwrap ===
    if (this.settings.enableWordwrap) {
      new WordwrapPublisher(this.app, this.settings, this);
    }

    // === some.pics ===
    if (this.settings.enablePics) {
      this.picsUploader = new PicsUploader(this.app, this.settings, this);

      this.addRibbonIcon("images", "Upload images in note to some.pics", () => {
        void this.picsUploader?.uploadAllEmbedsInNote();
      });

      this.addCommand({
        id: "upload-all-pics",
        name: "Upload all image embeds in note to some.pics",
        callback: () => this.picsUploader?.uploadAllEmbedsInNote(),
      });
      
      this.addRibbonIcon("image-plus", "Upload photo to some.pics", async () => {
        // A picture note is already on some.pics: send the note's changes instead of uploading again.
        const active = this.app.workspace.getActiveFile();
        if (active && this.picsUploader?.picIdForActiveNote()) {
          await this.picsUploader.publishPicNote(active);
          return;
        }

        const ctx = this.picsUploader?.resolveImageFromContext();

        if (!ctx) {
          new Notice("Select an image file or place cursor on an image embed in a note.");
          return;
        }

        if (ctx.url) {
          new PicUploadModal(this.app, this.picsUploader!, null, undefined, {
            remoteUrl: ctx.url,
            alt_text: ctx.altText,
            description: ctx.caption,
          }).open();
        } else if (ctx.file) {
          new PicUploadModal(this.app, this.picsUploader!, ctx.file, undefined,
            (ctx.caption || ctx.altText) ? { description: ctx.caption, alt_text: ctx.altText } : undefined
          ).open();
        } else {
          new Notice("Unsupported selection.");
        }
      });


      this.addCommand({
        id: "reload-pic-note",
        name: "Reload picture note from some.pics",
        checkCallback: (checking) => {
          const active = this.app.workspace.getActiveFile();
          if (!active || !this.picsUploader?.picIdForActiveNote()) return false;
          if (!checking) void this.picsUploader.reloadPicNote(active);
          return true;
        },
      });

      this.addCommand({
        id: "upload-pic",
        name: "Upload image to some.pics",
        checkCallback: (checking) => {
          const active = this.app.workspace.getActiveFile();
          if (active && this.picsUploader?.picIdForActiveNote()) {
            if (!checking) void this.picsUploader.publishPicNote(active);
            return true;
          }
          const ctx = this.picsUploader?.resolveImageFromContext();
          if (ctx) {
            if (!checking) {
              if (ctx.url) {
                new PicUploadModal(this.app, this.picsUploader!, null, undefined, {
                  remoteUrl: ctx.url,
                  alt_text: ctx.altText,
                  description: ctx.caption,
                }).open();
              } else {
                new PicUploadModal(this.app, this.picsUploader!, ctx.file ?? null, undefined,
                  (ctx.caption || ctx.altText) ? { description: ctx.caption, alt_text: ctx.altText } : undefined
                ).open();
              }
            }
            return true;
          }
          return false;
        },
      });

      // Pick a photo from the computer or phone and upload it without adding it to the vault.
      this.addCommand({
        id: "upload-pic-from-device",
        name: "Upload photo from this device to some.pics",
        callback: () => {
          const input = activeDocument.body.createEl("input", {
            attr: { type: "file", accept: "image/*" },
            cls: "somepics-file-picker",
          });
          input.addEventListener("change", () => {
            const picked = input.files?.[0];
            input.remove();
            if (picked) new PicUploadModal(this.app, this.picsUploader!, null, undefined, { localFile: picked }).open();
          });
          input.addEventListener("cancel", () => input.remove());
          input.click();
        },
      });
    }

    // Command: edit metadata if cursor is on a some.pics link
    this.addCommand({
      id: "edit-somepics-metadata",
      name: "Edit some.pics image metadata",
      callback: async () => {
        const notePicId = this.picsUploader?.picIdForActiveNote();
        if (notePicId) {
          await this.picsUploader?.openEditModal(notePicId);
          return;
        }

        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) {
          new Notice("No active editor");
          return;
        }
        const editor = view.editor;
        const cursor = editor.getCursor();
        const line = editor.getLine(cursor.line);

        // Regex to catch Markdown image/link URLs or raw URLs
        const urlRegex = /!\[.*?\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s)]+/g;

        let match: RegExpExecArray | null;
        let foundUrl: string | null = null;

        // Walk through matches on the line and pick one under the cursor
        while ((match = urlRegex.exec(line)) !== null) {
          const url = match[1] || match[0];
          const start = match.index;
          const end = start + match[0].length;

          if (cursor.ch >= start && cursor.ch <= end) {
            foundUrl = url;
            break;
          }
        }

        // If cursor isn't inside a URL, but there's only one on the line, use that
        if (!foundUrl) {
          urlRegex.lastIndex = 0;
          const allMatches = [...line.matchAll(urlRegex)];
          if (allMatches.length === 1) {
            foundUrl = allMatches[0][1] || allMatches[0][0];
          }
        }

        if (!foundUrl) {
          new Notice("No URL found on this line.");
          return;
        }

        // Extract some.pics ID
        let idMatch = foundUrl.match(/https:\/\/some\.pics\/pic\/([a-z0-9]+)/i);
        if (!idMatch) {
          // Match /publish/ID or /<username>/ID with various image extensions
          const username = this.settings.username || "[^/]+";
          const cdnPattern = new RegExp(
            `https://cdn\\.some\\.pics/(?:publish|${username})/([^.\\/]+)\\.(?:jpg|jpeg|png|gif|webp)`,
            "i"
          );
          idMatch = foundUrl.match(cdnPattern);
        }

        // Page links: username.some.pics/<id>, or your own base URL
        let picId = idMatch?.[1] ?? null;
        const base = this.settings.picsBaseUrl?.trim().replace(/\/+$/, "");
        if (!picId && (/\.some\.pics\//i.test(foundUrl) || (base && foundUrl.startsWith(`${base}/`)))) {
          picId = PicNotes.idFromUrl(foundUrl);
        }

        if (!picId) {
          new Notice("No some.pics link found here.");
          return;
        }

        await this.picsUploader?.openEditModal(picId);
      },
    });



    // Turn [[edit-somepics-<id>]] into clickable edit buttons
    this.registerMarkdownPostProcessor((el, _ctx) => {
      el.querySelectorAll("a").forEach((link: HTMLAnchorElement) => {
        const match = link.getAttribute("href")?.match(/^edit-somepics-(.+)$/);
        if (match) {
          const picId = match[1];

          link.innerText = "✏️ Edit";
          link.addClass("edit-somepics-link");

          link.addEventListener("click", (evt) => {
            evt.preventDefault();
            evt.stopPropagation(); // <-- stop Obsidian from opening/creating a file
            void this.picsUploader?.openEditModal(picId);
          });
        }
      });
    });

    // === paste.lol (Pastebin) ===
    if (this.settings.enablePastebin) {
      this.pastebinPublisher = new PasteBinPublisher(
        this.app,
        this.settings.token,
        this.settings.username,
        this.settings.pastebinBaseUrl
      );

      // Ribbon icon for publishing current note to paste.lol
      this.addRibbonIcon("clipboard", "Publish to paste.lol", () => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          void this.pastebinPublisher?.publishCurrentNote(file);
        } else {
          new Notice("No active note to publish.");
        }
      });

      // Command: Publish current note
      this.addCommand({
        id: "publish-to-pastebin",
        name: "Publish note to paste.lol",
        checkCallback: (checking) => {
          const file = this.app.workspace.getActiveFile();
          if (file) {
            if (!checking) {
              void this.pastebinPublisher?.publishCurrentNote(file);
            }
            return true;
          }
          return false;
        },
      });

      // Command: Delete paste
      this.addCommand({
        id: "delete-pastebin-entry",
        name: "Delete paste.lol entry",
        checkCallback: (checking) => {
          const file = this.app.workspace.getActiveFile();
          if (file) {
            if (!checking) {
              void this.pastebinPublisher?.deletePaste(file);
            }
            return true;
          }
          return false;
        },
      });
    }

    // === Settings ===
    this.addSettingTab(new SettingsTab(this.app, this));
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    // ChatGPT alt text was removed; don't keep an old API key around.
    delete (this.settings as { chatgptApiKey?: string }).chatgptApiKey;
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

export { OmglolPublish };
