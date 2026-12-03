import { App, PluginSettingTab, Setting, setIcon, FuzzySuggestModal, TFolder, Notice } from "obsidian";
import OmglolPublish from "./main";
import { MastodonPoster } from "./mastodonposter";
import { MastodonVisibility, PicNotesOrganize } from "./types";


export class SettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: OmglolPublish) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // === Shared OMG Settings ===
    new Setting(containerEl)
      .setName("Username")
      .setDesc("Your omg.lol username")
      .addText(text =>
        text
          .setPlaceholder("username")
          .setValue(this.plugin.settings.username || "")
          .onChange(async (value) => {
            this.plugin.settings.username = value.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Token")
      .setDesc("Your omg.lol API token")
      .addText(text => {
        text
          .setPlaceholder("token")
          .setValue(this.plugin.settings.token || "")
          .onChange(async (value) => {
            this.plugin.settings.token = value.trim();
            await this.plugin.saveSettings();
          });

        // Start masked
        text.inputEl.type = "password";

        // Eye toggle
        const eyeIcon = containerEl.createDiv({ cls: "clickable-icon omg-eye-icon" });
        setIcon(eyeIcon, "eye");

        let visible = false;
        eyeIcon.onclick = () => {
          visible = !visible;
          text.inputEl.type = visible ? "text" : "password";
          setIcon(eyeIcon, visible ? "eye-off" : "eye");
        };

        text.inputEl.parentElement?.appendChild(eyeIcon);

        return text;
      });

    new Setting(containerEl).setName("Modules").setHeading();
    // === Status.lol ===
    new Setting(containerEl)
      .setName("status.lol")
      .setDesc("Enable posting to status.lol")
      .addToggle(toggle =>
        toggle.setValue(this.plugin.settings.enableStatusPoster ?? true)
          .onChange(async (value) => {
            this.plugin.settings.enableStatusPoster = value;
            await this.plugin.saveSettings();
            this.display();
          })
      );
    // === Weblog.lol ===
    new Setting(containerEl)
      .setName("weblog.lol")
      .setDesc("Enable publishing to weblog.lol")
      .addToggle(toggle =>
        toggle.setValue(this.plugin.settings.enableWeblog ?? true)
          .onChange(async (value) => {
            this.plugin.settings.enableWeblog = value;
            await this.plugin.saveSettings();
            this.display();
          })
      );
    // === some.pics ===
    new Setting(containerEl)
      .setName("some.pics")
      .setDesc("Enable image uploads to some.pics")
      .addToggle(toggle =>
        toggle.setValue(this.plugin.settings.enablePics ?? true)
          .onChange(async (value) => {
            this.plugin.settings.enablePics = value;
            await this.plugin.saveSettings();
            this.display();
          })
      );
      // === Pastebin ===
      new Setting(containerEl)
        .setName("paste.lol")
        .setDesc("Enable publishing to paste.lol")
        .addToggle((toggle) =>
          toggle
            .setValue(this.plugin.settings.enablePastebin)
            .onChange(async (value) => {
              this.plugin.settings.enablePastebin = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );
      // === Wordwrap ===
      new Setting(containerEl)
        .setName("Wordwrap")
        .setDesc("Enable posting notes to wordwrap.lol. Reload the plugin after turning it on or off.")
        .addToggle((toggle) =>
          toggle
            .setValue(this.plugin.settings.enableWordwrap ?? false)
            .onChange(async (value) => {
              this.plugin.settings.enableWordwrap = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

    // === paste.lol Settings ===
    if (this.plugin.settings.enablePastebin) {
      new Setting(containerEl).setName("paste.lol").setHeading();

      new Setting(containerEl)
        .setName("Paste base URL")
        .setDesc("Only needed if you use a custom domain. Leave blank to use username.paste.lol automatically.")
        .addText(text =>
          text
            .setPlaceholder("https://username.paste.lol")
            .setValue(this.plugin.settings.pastebinBaseUrl || "")
            .onChange(async (value) => {
              this.plugin.settings.pastebinBaseUrl = value.trim().replace(/\/$/, "");
              await this.plugin.saveSettings();
            })
        );
    }

    // === Status.lol Settings ===
    if (this.plugin.settings.enableStatusPoster) {
      new Setting(containerEl).setName("status.lol").setHeading();

      new Setting(containerEl)
        .setName("Default emoji")
        .setDesc("Emoji to prepend if none is given")
        .addText(text =>
          text.setPlaceholder("💬")
            .setValue(this.plugin.settings.default_emoji)
            .onChange(async (value) => {
              this.plugin.settings.default_emoji = value;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Skip Mastodon post")
        .setDesc("Default for the status window: when on, \"Share to Mastodon\" starts unchecked")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.skip_mastodon_post)
            .onChange(async (value) => {
              this.plugin.settings.skip_mastodon_post = value;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Create a note for each status")
        .setDesc("Saves each status as its own note with its date, the Status tag and its status.lol link. With \"Also post to weblog\", that note is the weblog post.")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.createStatusNotes ?? false)
            .onChange(async (value) => {
              this.plugin.settings.createStatusNotes = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (this.plugin.settings.createStatusNotes) {
        new Setting(containerEl)
          .setName("Base folder path")
          .setDesc("Status notes are placed under this folder (e.g. runs.lol/status.lol). Weblog posts tagged Status are kept here too, and still show with everything else on the weblog.")
          .addText(text => {
            text
              .setPlaceholder("runs.lol/status.lol")
              .setValue(this.plugin.settings.statusFolder ?? "")
              .onChange(async (value) => {
                this.plugin.settings.statusFolder = value.trim();
                await this.plugin.saveSettings();
              });

            const browseBtn = text.inputEl.parentElement?.createEl("button", {
              text: "📁",
              cls: "clickable-icon",
            });
            browseBtn?.addEventListener("click", () => {
              new FolderSuggest(this.app, text.inputEl, "").open();
            });

            return text;
          });

        new Setting(containerEl)
          .setName("Organize by")
          .setDesc("Subfolders by the status's date")
          .addDropdown(dropdown =>
            dropdown
              .addOptions({ none: "None", year: "Year", month: "Year/Month" })
              .setValue(this.plugin.settings.statusFolderLayout ?? "month")
              .onChange(async (value) => {
                this.plugin.settings.statusFolderLayout = value as "none" | "year" | "month";
                await this.plugin.saveSettings();
              })
          );
      }

      if (this.plugin.settings.enableWeblog) {
        new Setting(containerEl)
          .setName("Also post to weblog")
          .setDesc("Default for the status window. The status also becomes a weblog post tagged Status, and Mastodon gets the weblog post instead of the status.lol one. Without \"Create a note for each status\", the post's note goes with your other weblog posts.")
          .addToggle(toggle =>
            toggle.setValue(this.plugin.settings.statusToWeblog ?? false)
              .onChange(async (value) => {
                this.plugin.settings.statusToWeblog = value;
                await this.plugin.saveSettings();
              })
          );
      }

      new Setting(containerEl)
        .setName("Keep a status log")
        .setDesc("Adds a line for each status to a log note")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.saveToNote ?? true)
            .onChange(async (value) => {
              this.plugin.settings.saveToNote = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

        if (this.plugin.settings.saveToNote) {
          new Setting(containerEl)
            .setName("Log note path")
            .setDesc("Full path to the log file (.md) folders will be created automatically")
            .addText(text => {
              text
              .setPlaceholder("Logs/status-log.md")
              .setValue(this.plugin.settings.logNotePath ?? "")
              .onChange(async (value) => {
                this.plugin.settings.logNotePath = value.trim();
                await this.plugin.saveSettings();
              });

            const browseBtn = text.inputEl.parentElement?.createEl("button", {
              text: "📁",
              cls: "clickable-icon",
            });

            browseBtn?.addEventListener("click", () => {
              new FolderSuggest(this.app, text.inputEl, "status-log.md").open();
            });

            return text;
          });
        }


      new Setting(containerEl)
        .setName("Also log to daily note")
        .setDesc("Append status to today's daily note as well")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.alsoLogToDaily ?? false)
            .onChange(async (value) => {
              this.plugin.settings.alsoLogToDaily = value;
              await this.plugin.saveSettings();
            })
        );
    }

    // === Weblog.lol Settings===
    if (this.plugin.settings.enableWeblog) {
      new Setting(containerEl).setName("weblog.lol").setHeading();

      new Setting(containerEl)
        .setName("Enable automatic renaming")
        .setDesc("Rename note to use slug after publishing")
        .addToggle(toggle =>
          toggle
            .setValue(this.plugin.settings.enableRenaming)
            .onChange(async (value) => {
              this.plugin.settings.enableRenaming = value;
              if (!value) this.plugin.settings.renamePages = false;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (this.plugin.settings.enableRenaming) {
        new Setting(containerEl)
          .setName("Rename pages")
          .setDesc("If frontmatter has `type: page`, rename those too")
          .addToggle(toggle =>
            toggle
              .setValue(this.plugin.settings.renamePages ?? false)
              .onChange(async (value) => {
                this.plugin.settings.renamePages = value;
                await this.plugin.saveSettings();
              })
          );
      }

      new Setting(containerEl)
        .setName("Keep nested tags private")
        .setDesc("Don't publish tags with a / in them, like Dogs/Lainey. They stay as tags in Obsidian.")
        .addToggle(toggle =>
          toggle
            .setValue(this.plugin.settings.skipNestedTags ?? false)
            .onChange(async (value) => {
              this.plugin.settings.skipNestedTags = value;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Slug word count")
        .setDesc("Number of words to use in auto-generated slug")
        .addText(text =>
          text.setPlaceholder("5")
            .setValue(this.plugin.settings.slugWordCount.toString())
            .onChange(async (value) => {
              const num = parseInt(value);
              if (!isNaN(num) && num > 0) {
                this.plugin.settings.slugWordCount = num;
                await this.plugin.saveSettings();
              }
            })
        );

      new Setting(containerEl)
        .setName("Relative links")
        .setDesc('Links between your notes omit the domain entirely, e.g. "/books" instead of "https://runs.lol/books". Turn this off to set a custom base URL below.')
        .addToggle(toggle =>
          toggle
            .setValue(this.plugin.settings.weblogRelativeLinks ?? false)
            .onChange(async (value) => {
              this.plugin.settings.weblogRelativeLinks = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (!this.plugin.settings.weblogRelativeLinks) {
        new Setting(containerEl)
          .setName("Weblog base URL")
          .setDesc("Only needed if you use a custom domain. Leave blank to use username.weblog.lol automatically. (e.g. https://runs.lol)")
          .addText(text =>
            text
              .setPlaceholder("https://username.weblog.lol")
              .setValue(this.plugin.settings.weblogBaseUrl || "")
              .onChange(async (value) => {
                this.plugin.settings.weblogBaseUrl = value.trim().replace(/\/$/, "");
                await this.plugin.saveSettings();
              })
          );
      }

      new Setting(containerEl)
        .setName("Post path format override")
        .setDesc('Blank = auto-detect. Otherwise set your own, e.g. /Y/m/d/, or "/" for a flat structure.')
        .addText(text =>
          text
            .setPlaceholder("/Y/m/d/")
            .setValue(this.plugin.settings.weblogPathFormatOverride || "")
            .onChange(async (value) => {
              this.plugin.settings.weblogPathFormatOverride = value.trim();
              await this.plugin.saveSettings();
            })
        )
        .addButton(button =>
          button
            .setButtonText("Verify against omg.lol")
            .onClick(async () => {
              const publisher = this.plugin.weblogPublisher;
              if (!publisher) {
                new Notice("Enable weblog publishing first.");
                return;
              }
              button.setDisabled(true);
              try {
                const live = await publisher.fetchPostPathFormatFromApi();
                const override = this.plugin.settings.weblogPathFormatOverride?.trim();
                if (!live) {
                  new Notice("Couldn't read a post path format from omg.lol.");
                } else if (!override) {
                  new Notice(`omg.lol reports "${live}" (no override set, so this is already what gets used).`);
                } else if (live === override) {
                  new Notice(`✅ Matches your account's configuration ("${live}").`);
                } else {
                  new Notice(`⚠️ Your account's configuration is "${live}", but your override is "${override}".`);
                }
              } catch (error) {
                console.error("Failed to verify post path format:", error);
                new Notice(`Failed to reach omg.lol to verify: ${error instanceof Error ? error.message : error}`);
              } finally {
                button.setDisabled(false);
              }
            })
        );

      new Setting(containerEl)
        .setName("Auto-organize posts by date")
        .setDesc("Move each post into a yyyy/mm subfolder under the base path after publishing. Re-publishing corrects the location if the date changed.")
        .addToggle(toggle =>
          toggle
            .setValue(this.plugin.settings.enableAutoOrganize ?? false)
            .onChange(async (value) => {
              this.plugin.settings.enableAutoOrganize = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (this.plugin.settings.enableAutoOrganize) {
        new Setting(containerEl)
          .setName("Base folder path")
          .setDesc("Posts will be placed at base/yyyy/mm/filename (e.g. runs.lol/weblog/posts)")
          .addText(text => {
            text
              .setPlaceholder("runs.lol/weblog/posts")
              .setValue(this.plugin.settings.autoOrganizeBasePath ?? "")
              .onChange(async (value) => {
                this.plugin.settings.autoOrganizeBasePath = value.trim();
                await this.plugin.saveSettings();
              });

            const browseBtn = text.inputEl.parentElement?.createEl("button", {
              text: "📁",
              cls: "clickable-icon",
            });

            browseBtn?.addEventListener("click", () => {
              new FolderSuggest(this.app, text.inputEl, "").open();
            });

            return text;
          });
      }

      new Setting(containerEl)
        .setName("Import base path")
        .setDesc("Folder where imported posts land (yyyy/mm subfolders created automatically). Falls back to base folder path if set. Leave blank to be prompted at import time.")
        .addText(text => {
          text
            .setPlaceholder("weblog/posts")
            .setValue(this.plugin.settings.weblogImportPath ?? "")
            .onChange(async (value) => {
              this.plugin.settings.weblogImportPath = value.trim();
              await this.plugin.saveSettings();
            });

          const browseBtn = text.inputEl.parentElement?.createEl("button", {
            text: "📁",
            cls: "clickable-icon",
          });

          browseBtn?.addEventListener("click", () => {
            new FolderSuggest(this.app, text.inputEl, "").open();
          });

          return text;
        });

      // === Mastodon ===
      new Setting(containerEl)
        .setName("Mastodon")
        .setDesc("Enables Mastodon support when publishing to the weblog")
        .addToggle((toggle) =>
          toggle
            .setValue(this.plugin.settings.enableMastodon ?? false)
            .onChange(async (value) => {
              this.plugin.settings.enableMastodon = value;
              // Start from today, so editing older posts never asks to toot them.
              if (value && !this.plugin.settings.mastodonSince) {
                this.plugin.settings.mastodonSince = new Date().toLocaleDateString("sv-SE");
              }
              await this.plugin.saveSettings();
              this.display();
            })
        );
    }

    // === Mastodon Settings (part of Weblog) ===
    if (this.plugin.settings.enableWeblog && this.plugin.settings.enableMastodon) {

      new Setting(containerEl)
        .setName("Instance")
        .setDesc("Your Mastodon server, e.g. social.lol")
        .addText(text =>
          text
            .setPlaceholder("social.lol")
            .setValue(this.plugin.settings.mastodonInstance || "")
            .onChange(async (value) => {
              this.plugin.settings.mastodonInstance = value.trim();
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Access token")
        .setDesc("In Mastodon go to Preferences → Development → New application, give it the profile, write:statuses and write:media scopes, then copy \"Your access token\" here.")
        .addText(text => {
          text
            .setPlaceholder("token")
            .setValue(this.plugin.settings.mastodonToken || "")
            .onChange(async (value) => {
              this.plugin.settings.mastodonToken = value.trim();
              await this.plugin.saveSettings();
            });
          text.inputEl.type = "password";

          const eyeIcon = containerEl.createDiv({ cls: "clickable-icon omg-eye-icon" });
          setIcon(eyeIcon, "eye");
          let visible = false;
          eyeIcon.onclick = () => {
            visible = !visible;
            text.inputEl.type = visible ? "text" : "password";
            setIcon(eyeIcon, visible ? "eye-off" : "eye");
          };
          text.inputEl.parentElement?.appendChild(eyeIcon);
          return text;
        })
        .addButton(button =>
          button
            .setButtonText("Check")
            .onClick(async () => {
              const poster = new MastodonPoster(this.plugin.settings);
              if (!poster.isConfigured) {
                new Notice("Fill in the instance and access token first.");
                return;
              }
              button.setDisabled(true);
              try {
                new Notice(`✅ Connected as ${await poster.verify()}`);
              } catch (error) {
                new Notice(`❌ ${error instanceof Error ? error.message : error}`);
              } finally {
                button.setDisabled(false);
              }
            })
        );

      new Setting(containerEl)
        .setName("Default visibility")
        .setDesc("You can change it for each post in the preview")
        .addDropdown(dropdown =>
          dropdown
            .addOptions({ public: "Public", unlisted: "Unlisted", private: "Followers only" })
            .setValue(this.plugin.settings.mastodonVisibility ?? "public")
            .onChange(async (value) => {
              this.plugin.settings.mastodonVisibility = value as MastodonVisibility;
              await this.plugin.saveSettings();
            })
        );

      const tokens = "Tokens: {{title}}, {{link}}, {{content}}, {{summary}} (first paragraph), {{tags}}, {{hashtags}}.";

      new Setting(containerEl)
        .setName("Template for posts with a title")
        .setDesc(tokens)
        .addTextArea(text => {
          text
            .setPlaceholder("{{title}} - {{link}}")
            .setValue(this.plugin.settings.mastodonTitledTemplate || "")
            .onChange(async (value) => {
              this.plugin.settings.mastodonTitledTemplate = value;
              await this.plugin.saveSettings();
            });
          text.inputEl.rows = 3;
          return text;
        });

      new Setting(containerEl)
        .setName("Template for posts without a title")
        .setDesc(`Short posts. Images are attached rather than linked. ${tokens}`)
        .addTextArea(text => {
          text
            .setPlaceholder("{{content}}\n\n{{link}}")
            .setValue(this.plugin.settings.mastodonUntitledTemplate || "")
            .onChange(async (value) => {
              this.plugin.settings.mastodonUntitledTemplate = value;
              await this.plugin.saveSettings();
            });
          text.inputEl.rows = 3;
          return text;
        });

      new Setting(containerEl)
        .setName("Only offer for posts dated on or after")
        .setDesc("YYYY-MM-DD. Older posts are never offered when you publish them, but the \"Post this weblog post to Mastodon\" command still works on them.")
        .addText(text =>
          text
            .setPlaceholder("2026-10-26")
            .setValue(this.plugin.settings.mastodonSince || "")
            .onChange(async (value) => {
              const day = value.trim();
              if (day === "" || /^\d{4}-\d{2}-\d{2}$/.test(day)) {
                this.plugin.settings.mastodonSince = day;
                await this.plugin.saveSettings();
              }
            })
        );
    }

    // === some.pics Settings===
    if (this.plugin.settings.enablePics) {
      new Setting(containerEl).setName("some.pics").setHeading();

      new Setting(containerEl)
        .setName("Default tags")
        .setDesc("Tags to apply to all uploaded images (comma or space separated)")
        .addText(text =>
          text
            .setPlaceholder("obsidian upload")
            .setValue(this.plugin.settings.defaultPicsTags || "")
            .onChange(async (value) => {
              this.plugin.settings.defaultPicsTags = value.trim();
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Link base URL")
        .setDesc("Your own domain for picture links, e.g. https://pics.runs.lol. Leave blank to use username.some.pics.")
        .addText(text =>
          text
            .setPlaceholder("https://username.some.pics")
            .setValue(this.plugin.settings.picsBaseUrl || "")
            .onChange(async (value) => {
              this.plugin.settings.picsBaseUrl = value.trim().replace(/\/+$/, "");
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Delete after upload")
        .setDesc("Remove original image file from vault after uploading")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.deleteAfterUpload ?? false)
            .onChange(async (value) => {
              this.plugin.settings.deleteAfterUpload = value;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Create a note for each picture")
        .setDesc("Saves a note with the picture, its description, the original file name, and the note it was uploaded from. In a picture note, the upload button edits the picture instead.")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.createPicNotes ?? false)
            .onChange(async (value) => {
              this.plugin.settings.createPicNotes = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (this.plugin.settings.createPicNotes) {
        new Setting(containerEl)
          .setName("Base folder path")
          .setDesc("Picture notes are placed under this folder (e.g. runs.lol/some.pics)")
          .addText(text => {
            text
              .setPlaceholder("runs.lol/some.pics")
              .setValue(this.plugin.settings.picNotesPath ?? "")
              .onChange(async (value) => {
                this.plugin.settings.picNotesPath = value.trim();
                await this.plugin.saveSettings();
              });

            const browseBtn = text.inputEl.parentElement?.createEl("button", {
              text: "📁",
              cls: "clickable-icon",
            });

            browseBtn?.addEventListener("click", () => {
              new FolderSuggest(this.app, text.inputEl, "").open();
            });

            return text;
          });

        new Setting(containerEl)
          .setName("Organize by")
          .setDesc("Subfolders by upload date")
          .addDropdown(dropdown =>
            dropdown
              .addOptions({ none: "None", year: "Year", month: "Year/Month" })
              .setValue(this.plugin.settings.picNotesOrganize ?? "year")
              .onChange(async (value) => {
                this.plugin.settings.picNotesOrganize = value as PicNotesOrganize;
                await this.plugin.saveSettings();
              })
          );
      }

      new Setting(containerEl)
        .setName("Keep an upload log")
        .setDesc("Adds a row for each upload to a log table")
        .addToggle(toggle =>
          toggle.setValue(this.plugin.settings.maintainPicsLog ?? false)
            .onChange(async (value) => {
              this.plugin.settings.maintainPicsLog = value;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      if (this.plugin.settings.maintainPicsLog) {
        new Setting(containerEl)
          .setName("Monthly log files")
          .setDesc("Split the log into monthly files with an index")
          .addToggle(toggle =>
            toggle
              .setValue(this.plugin.settings.monthlyPicsLogs)
              .onChange(async (value) => {
                this.plugin.settings.monthlyPicsLogs = value;
                await this.plugin.saveSettings();
              })
          );

        new Setting(containerEl)
          .setName("Log note path")
          .setDesc("Full path to the log file (.md) folders will be created automatically")
          .addText(text => {
              text
              .setPlaceholder("Logs/pics-upload-log.md")
              .setValue(this.plugin.settings.picsLogPath ?? "")
              .onChange(async (value) => {
                this.plugin.settings.picsLogPath = value.trim();
                await this.plugin.saveSettings();
              });

            const browseBtn = text.inputEl.parentElement?.createEl("button", {
              text: "📁",
              cls: "clickable-icon",
            });

            browseBtn?.addEventListener("click", () => {
              new FolderSuggest(this.app, text.inputEl, "pics-upload-log.md").open();
            });

            return text;
          });
      }
    }

    // === Wordwrap Settings ===
    if (this.plugin.settings.enableWordwrap) {
      new Setting(containerEl).setName("Wordwrap").setHeading();

      new Setting(containerEl)
        .setName("Wordwrap API key")
        .setDesc("Optional. A key made in Wordwrap's settings only works for Wordwrap. Leave blank to use your omg.lol API key.")
        .addText((text) => {
          text.inputEl.type = "password";
          text
            .setValue(this.plugin.settings.wordwrapToken || "")
            .onChange(async (value) => {
              this.plugin.settings.wordwrapToken = value.trim();
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName("Default font")
        .setDesc("One of your Wordwrap fonts. Leave blank for Wordwrap's default.")
        .addText((text) =>
          text
            .setValue(this.plugin.settings.wordwrapFont || "")
            .onChange(async (value) => {
              this.plugin.settings.wordwrapFont = value.trim();
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Share to Mastodon by default")
        .setDesc("Wordwrap posts it to Mastodon itself, if Mastodon is connected in Wordwrap's settings.")
        .addToggle((toggle) =>
          toggle
            .setValue(this.plugin.settings.wordwrapMastodon ?? false)
            .onChange(async (value) => {
              this.plugin.settings.wordwrapMastodon = value;
              await this.plugin.saveSettings();
            })
        );
    }
  }
}

// ===== Helper: Logic for Fuzzy Suggest for Folders =====
  class FolderSuggest extends FuzzySuggestModal<TFolder> {
    constructor(
      app: App,
      private targetInputEl: HTMLInputElement,
      private defaultFileName: string
    ) {
      super(app);
      this.setPlaceholder("Select a folder…");
    }

    getItems(): TFolder[] {
      return this.app.vault
        .getAllLoadedFiles()
        .filter((f): f is TFolder => f instanceof TFolder);
    }

    getItemText(folder: TFolder): string {
      return folder.path;
    }

    onChooseItem(folder: TFolder) {
      const current = this.targetInputEl.value.trim();

      // Extract filename if one exists
      const parts = current.split("/");
      const lastPart = parts[parts.length - 1];
      const hasFilename = lastPart && !current.endsWith("/");

      const filename = hasFilename ? lastPart : this.defaultFileName;

      this.targetInputEl.value = `${folder.path}/${filename}`;
      this.targetInputEl.dispatchEvent(new Event("input"));
    }

  }




