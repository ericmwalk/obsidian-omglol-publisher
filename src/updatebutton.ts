// ======= Update on omg.lol =======

import { App, Notice, Plugin, TFile } from "obsidian";

/**
 * One button that updates whatever the open note already is on omg.lol.
 * It reads the note's frontmatter and runs the matching publish command.
 * First match wins:
 *   1. type: weblog + entry: configuration → weblog configuration
 *   2. type: Template                      → weblog template
 *   3. type: profile + entry: web          → profile page
 *   4. type: profile + entry: now          → /now page
 *   5. type: status + entry: bio           → status.lol bio
 *   6. statuslog:                          → the status (and its weblog post)
 *   7. somepics:                           → the picture on some.pics
 *   8. paste_id:                           → the paste
 *   9. wordwrap:                           → the Wordwrap entry
 *  10. entry:                              → weblog post or page (drafts stay drafts)
 * Anything else isn't on omg.lol yet; creating it is left to the other buttons.
 */

type Route = { label: string; command: string };

export class UpdateButton {
  constructor(
    private app: App,
    private plugin: Plugin
  ) {
    this.plugin.addRibbonIcon("refresh-cw", "Update on omg.lol", () => this.updateActiveNote());
    this.plugin.addCommand({
      id: "update-on-omglol",
      name: "Update on omg.lol",
      callback: () => this.updateActiveNote(),
    });
  }

  private routeFor(file: TFile): Route | null {
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (!fm) return null;
    const has = (key: string) => String(fm[key] ?? "").trim() !== "";

    // Matched the same way each publisher checks its own notes.
    if (fm.type === "weblog" && fm.entry === "configuration") {
      return { label: "weblog configuration", command: "publish-weblog-configuration" };
    }
    if (String(fm.type ?? "").toLowerCase() === "template") {
      return { label: "weblog template", command: "publish-weblog-template" };
    }
    if (fm.type === "profile" && fm.entry === "web") {
      return { label: "profile page", command: "publish-profile-web" };
    }
    if (fm.type === "profile" && fm.entry === "now") {
      return { label: "/now page", command: "publish-now-page" };
    }
    if (fm.type === "status" && fm.entry === "bio") {
      return { label: "status.lol bio", command: "publish-status-bio" };
    }
    if (has("statuslog")) return { label: "status", command: "update-status-lol" };
    if (has("somepics")) return { label: "picture", command: "upload-pic" };
    if (has("paste_id")) return { label: "paste", command: "publish-to-pastebin" };
    if (has("wordwrap")) return { label: "Wordwrap entry", command: "update-wordwrap" };
    if (has("entry")) return { label: "weblog post", command: "publish-weblog-post" };
    return null;
  }

  private updateActiveNote() {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== "md") {
      new Notice("Open a note to update it on omg.lol.");
      return;
    }

    if ((this.plugin as Plugin & { stillPosting?: (f: TFile) => boolean }).stillPosting?.(file)) return;

    const route = this.routeFor(file);
    if (!route) {
      new Notice(
        "This note isn't on omg.lol yet. To create it, use Publish to Weblog, Post this note to status.lol, or Publish note to paste.lol.",
        8000
      );
      return;
    }

    const commands = (this.app as unknown as {
      commands: { executeCommandById(id: string): boolean };
    }).commands;
    if (!commands.executeCommandById(`${this.plugin.manifest.id}:${route.command}`)) {
      new Notice(`Couldn't update this ${route.label}. Check that it's turned on in settings.`);
    }
  }
}
