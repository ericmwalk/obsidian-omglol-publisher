export interface StatusPosterSettings {
  skip_mastodon_post: boolean;
  default_emoji: string;
  saveToNote?: boolean;
  logNotePath?: string | null;
  alsoLogToDaily?: boolean;
  enableStatusPoster?: boolean;
  statusToWeblog?: boolean; // default for "Also post to weblog" in the status window
  createStatusNotes?: boolean; // a note for each status (and the weblog post, when posted there) in statusFolder
  statusFolder?: string; // where status notes are kept
  statusFolderLayout?: "none" | "year" | "month"; // subfolders under statusFolder
}

export interface WeblogPublisherSettings {
  enableWeblog?: boolean;
  enableRenaming: boolean;
  renamePages: boolean;
  skipNestedTags?: boolean; // keep tags like Dogs/Lainey in Obsidian only
  slugWordCount: number;
  weblogBaseUrl: string;
  weblogRelativeLinks?: boolean;
  weblogPathFormatOverride?: string;
  enableAutoOrganize?: boolean;
  autoOrganizeBasePath?: string;
  weblogImportPath?: string;
}

export interface PicsUploaderSettings {
  enablePics?: boolean;
  defaultPicsTags: string; 
  deleteAfterUpload?: boolean;
  maintainPicsLog?: boolean;
  picsLogPath?: string;
  monthlyPicsLogs: boolean;
  picsBaseUrl?: string; // your own domain for picture links; blank = username.some.pics
  createPicNotes?: boolean;
  picNotesPath?: string;
  picNotesOrganize?: PicNotesOrganize;

}
export type PicNotesOrganize = "none" | "year" | "month";

export interface PastebinSettings {
  enablePastebin: boolean;
  pastebinBaseUrl: string;
}

export interface WordwrapSettings {
  enableWordwrap?: boolean;
  wordwrapToken?: string; // Wordwrap-only API key; blank uses the omg.lol key
  wordwrapFont?: string; // default font; blank uses Wordwrap's default
  wordwrapMastodon?: boolean; // default for "Share to Mastodon" when publishing
}

export type MastodonVisibility = "public" | "unlisted" | "private";

export interface MastodonSettings {
  enableMastodon?: boolean;
  mastodonInstance?: string;
  mastodonToken?: string;
  mastodonVisibility?: MastodonVisibility;
  mastodonTitledTemplate?: string;
  mastodonUntitledTemplate?: string;
  // YYYY-MM-DD. Posts dated earlier are never offered, so editing old posts
  // (already shared some other way) doesn't ask to toot them.
  mastodonSince?: string;
}

export interface SharedOmgSettings {
  username: string;
  token: string;
  apiToken: string; // still shared across modules
  address: string;
}

export interface CombinedSettings
  extends SharedOmgSettings,
    StatusPosterSettings,
    WeblogPublisherSettings,
    PicsUploaderSettings,
    PastebinSettings,
    WordwrapSettings,
    MastodonSettings {}

export const DEFAULT_SETTINGS: CombinedSettings = {
  username: "",
  token: "",
  apiToken: "",
  address: "",

  // Status defaults
  skip_mastodon_post: true,
  default_emoji: "💬",
  saveToNote: true,
  logNotePath: "status-log",
  alsoLogToDaily: false,
  enableStatusPoster: true,
  statusToWeblog: false,
  createStatusNotes: false,
  statusFolder: "",
  statusFolderLayout: "month",

  // Weblog defaults
  enableWeblog: true,
  enableRenaming: true,
  renamePages: false,
  skipNestedTags: false,
  slugWordCount: 5,
  weblogBaseUrl: "",
  weblogRelativeLinks: false,
  weblogPathFormatOverride: "",
  enableAutoOrganize: false,
  autoOrganizeBasePath: "",
  weblogImportPath: "",

  // Pics defaults
  enablePics: false,
  defaultPicsTags: "omgPublish",
  deleteAfterUpload: false,
  maintainPicsLog: false,
  monthlyPicsLogs: false,
  picsLogPath: "_pics-upload-log.md",
  picsBaseUrl: "",
  createPicNotes: false,
  picNotesPath: "",
  picNotesOrganize: "year",

  // Pastebin
  enablePastebin: true,
  pastebinBaseUrl: "",

  // Wordwrap
  enableWordwrap: false,
  wordwrapToken: "",
  wordwrapFont: "",
  wordwrapMastodon: false,

  // Mastodon
  enableMastodon: false,
  mastodonInstance: "",
  mastodonToken: "",
  mastodonVisibility: "public",
  mastodonTitledTemplate: "{{title}} - {{link}}",
  mastodonUntitledTemplate: "{{content}}\n\n{{link}}",
  mastodonSince: "",

};
