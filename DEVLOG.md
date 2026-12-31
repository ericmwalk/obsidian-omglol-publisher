# Dev Log — OMG.lol Publisher

---

## v3.0.0 — 2026-12-31

### Release notes
> ### Update on omg.lol
> - One new button and command that updates whatever the open note already is: weblog configuration, template, profile page, /now page, status.lol bio, status, picture, paste, or weblog post/page. It goes by the note's frontmatter (table in the README)
> - It only updates; new posts and pastes are still created with Publish to weblog and Publish note to paste.lol
>
> ### Post weblog posts to Mastodon
> - New Mastodon setting under Weblog: when a post first goes public, a preview lets you edit the toot, pick up to 4 images with alt text, and choose visibility
> - Separate toot templates for titled and untitled posts; the toot link is saved as `mastodon:` and published as a `Mastodon:` metadata line
> - New command: Post this weblog post to Mastodon
>
> ### Statuses can also become weblog posts
> - **Also post to weblog** in the status window publishes the status as an untitled weblog post tagged `Status`, and **Share to Mastodon** toots it
> - Optional note for each status, with a `statuslog:` link; **Update status on status.lol from this note** sends edits back
> - New command: **Post this note to status.lol** posts a note you've already written as a status (and weblog post), so a status can have a picture uploaded to some.pics first
>
> ### some.pics
> - Optional note for each picture; edit the note and the upload button sends the changes
> - New commands: Reload picture note from some.pics, Upload photo from this device to some.pics
> - Link base URL setting for your own domain, Post to Mastodon toggle, and upload log fixes
> - ChatGPT alt text has been removed
>
> ### Also
> - **Wordwrap**: turn it on under Modules to post a note to [wordwrap.lol](https://wordwrap.lol), update it, or publish, unpublish and delete it from the note
> - **Keep nested tags private**: tags like `Dogs/Lainey` stay in Obsidian
> - Fixes: canceling the image warning no longer leaves a note published; template publishing ignores ```` ```html ```` mentioned in text; `entry: template` (lowercase) is recognized
> - Fixed the plugin failing to load on iPhones and iPads running iOS older than 16.4
> - Command names and settings now use sentence case, as Obsidian asks (your hotkeys still work)
> - The plugin's styles no longer change other plugins' windows
> - Now needs Obsidian 1.6.6 or newer
>
> Full details in [DEVLOG.md](DEVLOG.md).

### Update on omg.lol button
- New **Update on omg.lol** ribbon button and command: it reads the open note's frontmatter and runs the matching publish command, so one button updates a weblog configuration, template, profile page, /now page, status.lol bio, status, picture, paste or weblog post/page (table in the README)
- Update only: a note that isn't on omg.lol yet gets a message pointing to Publish to Weblog, Post this note to status.lol or Publish note to paste.lol. Statuses and pics are still created from their own buttons
- The other buttons and commands are unchanged

### Post weblog posts to Mastodon
- New **Mastodon** toggle at the end of the Weblog settings. It posts straight to your Mastodon account with a personal access token (Preferences → Development → New application, scopes `profile`, `write:statuses`, `write:media`), plus a **Check** button to test the connection
- When a post first goes public, a preview opens with the toot text (editable, with a character count from your server's limit), the post's images to attach (up to 4, with their alt text), and visibility. **Skip** saves `mastodon: skip` so it isn't offered again
- Two templates: one for posts with a title (default `{{title}} - {{link}}`) and one for short untitled posts (default `{{content}}\n\n{{link}}`). Tokens: `{{title}}`, `{{link}}`, `{{content}}`, `{{summary}}`, `{{tags}}`, `{{hashtags}}`
- The toot's link is saved as `mastodon:` in the note's frontmatter and published to omg.lol as a `Mastodon:` metadata line, so a weblog template can use it later (e.g. for comments)
- Only posts dated on or after the day you turn it on are offered, so editing older posts never asks. Updates, drafts, pages and batch publish don't ask either
- New command: **"Post this weblog post to Mastodon"** for posts that are already published

### Statuses can also become weblog posts
- The status window has two switches: **Also post to weblog** and **Share to Mastodon** (was "Post to social.lol")
- With **Also post to weblog** on, the status still goes to status.lol (never cross-posted from there) and is also published as an untitled weblog post tagged `Status`. **Share to Mastodon** then toots the weblog post right away with the untitled template (no preview) and saves its link as `mastodon:`; with it off the post gets `mastodon: skip`
- With it off, nothing changes: Share to Mastodon lets status.lol cross-post as before. If Mastodon isn't set up for the weblog, status.lol shares it instead
- The status log line (daily note and log note) gets a second line, `✍️ [[post]]`, linking the weblog post
- The weblog post (and its toot) is published before the status, and the status is sent with `external_url` set to the toot, or to the weblog post when it wasn't tooted. status.lol's **Respond** link then goes to the same toot as the weblog post's replies
- New **Also post to weblog** setting (Status section) sets the window's default; **Skip Mastodon post** still sets the Mastodon default
- Status settings laid out like the some.pics ones: **Create a note for each status**, with its **Base folder path** and **Organize by** (None, Year, Year/Month), then **Also post to weblog**, **Keep a status log** (was "Save to note") and **Also log to Daily Note**
- With **Create a note for each status** on, a status that isn't posted to the weblog gets its own note (date, `Status` tag, `statuslog:` link; no `status: published`). With **Also post to weblog**, the weblog post is that note, created and kept in the status folder. Publishing or batch publishing any post tagged Status files it there
- A status's note always gets `statuslog:` with its status.lol link, including the weblog post's note (added once status.lol answers; it reaches omg.lol on the post's next publish)
- New command **Post this note to status.lol**, for a note that isn't on omg.lol yet (no `statuslog:`, `entry:`, `paste_id:`, `somepics:` or `type:`). It opens the status window showing the note's text, with the same two switches, and the note itself becomes the status's note: with **Also post to weblog** it's published as the untitled `Status` post (dated now, `Status` tag added, filed in the status folder); without it, it gets `date`, the `Status` tag and `statuslog:` where it is. After that, the Update button handles it
  - Local image embeds (`![[…]]`) stop it with a message to upload them first, since status.lol only shows pictures that are online (some.pics works)
  - A `title:` in the frontmatter (removed when posting, since statuses have none) or a body that starts with a `#` heading gets a warning first
  - If status.lol fails, the note is left as it is (no "Failed Status" note)
- While a status (and its weblog post and toot) is still being posted, that note can't be published or updated again; Update shows "Still posting this note". Before, hitting Update during a slow image upload to Mastodon found no `mastodon:` link yet and offered a second toot
- On a status's note (it has `statuslog:`), the **Post to status.lol** button, or the new **Update status on status.lol from this note** command, sends the note's text and emoji to that status. If the note is also a published weblog post, it's republished in the same go. Mastodon isn't touched; batch publish never updates status.lol

### Keep nested tags private
- New **Keep nested tags private** setting (Weblog). Tags with a `/`, like `Dogs/Lainey`, stay in Obsidian and aren't published

### some.pics
- New **Create a note for each picture** setting, with a base folder and **Organize by** (None, Year, Year/Month). Each upload gets a note named from its upload date and description, holding the picture with its alt text, the description, and Additional Information (original file name, date taken from EXIF, and the note it was uploaded from). Frontmatter: `date` (upload time), `somepics` (the picture's link), `mastodon` (when cross-posted) and `tags`
- In a picture note, the note is the source: the upload button sends its description (the italic lines under the image), alt text and flat tags straight to some.pics, with no window. Nested tags like `Dogs/Darby` stay in Obsidian, and hide-from-public is left as it is. Edits also update the picture's existing Mastodon post
- **Edit some.pics image metadata** in a picture note opens the full edit window filled from the note, for the hide-from-public and Mastodon toggles
- New command: **Reload picture note from some.pics** rewrites the note from some.pics (e.g. after a change on the website)
- Editing elsewhere (the log's ✏️ links, a some.pics link in a post) uses the full window with some.pics as the source, and refreshes the picture's note after **Update**
- New command: **Upload photo from this device to some.pics** opens the computer's file picker (the photo library on a phone) and the usual upload window. The photo goes straight to some.pics without being added to the vault; its picture note is still created, with no "uploaded from" note
- New **Link base URL** setting for picture links on your own domain (e.g. `https://pics.runs.lol`); blank uses `username.some.pics`
- Upload log: the 📷 link now uses the real picture link (the old `some.pics/username/id` format didn't work), **Taken On** is filled for remote uploads too, and with picture notes on the file name links to the picture's note. Its settings are now grouped under **Keep an upload log**
- The edit command also recognizes `username.some.pics/<id>` and base-URL links
- New **Post to Mastodon** toggle in the upload/edit window
- ChatGPT alt text generation is being removed now. Uploads use the file name as alt text, as they do without an API key

### Fixes
- Canceling the image warning no longer leaves the note marked `status: published`
- Publishing a template no longer fails with "No HTML code block found" when the note's text mentions ```` ```html``` ````; only fences at the start of a line count
- `entry: template` (lowercase) is now recognized as the main template, instead of being published as a separate template named "template"

### Wordwrap
- New **Wordwrap** module, off by default, with commands to post a note as an entry, update it, publish a draft, unpublish and delete. It can use its own Wordwrap-only API key, and Wordwrap shares to Mastodon itself. The note keeps `wordwrap:`, `wordwrap_url:` and `wordwrap_status:`

### Housekeeping
- Weblog post text is built in one place (`composePost`) for single and batch publishing

### Obsidian plugin guidelines pass (release prep)
- Wikilink resolving no longer uses a regex lookbehind (`(?<!!)`). iOS before 16.4 can't parse one, so the whole plugin failed to load there; embeds are now skipped in the replace callback instead
- `minAppVersion` raised to 1.6.6, since some.pics **Delete after upload** uses `fileManager.trashFile`
- Command names, settings, modal titles and buttons in sentence case. Command ids are unchanged, so hotkeys keep working. The settings tab no longer has a top "omg.lol Plugin" heading, and "omg.lol Modules Enabled" is now "Modules"
- Modal titles use `setTitle()` instead of an `h2`; the import folder prompt's inline styles moved to a CSS class
- `styles.css` rules for `.modal .modal-content` and `.modal .setting-item` changed every modal in Obsidian; they're scoped to the plugin's own modals (`.omg-modal`) now
- Unhandled promises fixed (frontmatter modal callback, ✏️ edit links); popout-safe `activeDocument` for the file picker; unused `extractFencedContent` and `useTitle` removed
- Release workflow: `versions.json` was getting junk `"vX.Y.Z": "X.Y.Z"` entries and empty "Bump version to" commits; it now records the real minAppVersion. Node 20 for builds
- Why installs were failing: `manifest.json` on main said 2.8.5 but there was no 2.8.5 release, so Obsidian had nothing to download. Never push a version bump to main without its release
- Manifest description reworded and README rewritten for 3.0.0, with a privacy and network use section

---

## v2.7.0 — 2026-06-11 (in progress)

### Weblog import from omg.lol
- New command: **"Import Weblog Posts from omg.lol"** — fetches all existing weblog entries via `GET /address/{username}/weblog/entries` in a single API call and creates local notes for each one
- Full frontmatter is written on import: `entry` (ID for future publish/update), `slug`, `title`, `date` (converted from Unix timestamp to YYYY-MM-DD), `status` (API `live` → `published`, `draft` → `draft`), and `tags` (parsed from the `Tags:` line in the raw `source` field)
- Body content comes from the `body` field (clean markdown, no frontmatter), so no stripping needed
- Duplicate guard: skips any entry whose `entry` ID already exists in the vault, and also skips if the target file path already exists
- Posts land at `basePath/posts/yyyy/mm/YYYY-MM-DD_slug.md` (or `slug.md` if auto-renaming is disabled)
- Pages land at `basePath/pages/slug.md` — no date subfolder, and `type: page` is added to frontmatter
- Path resolution order: new **Import base path** setting → existing **Base folder path** (auto-organize) → prompt modal at import time
- New **Import base path** setting added to Weblog Settings — always visible (not gated on auto-organize toggle), with folder browser button
- Final notice shows count of imported vs. skipped posts

---

## v2.6.0 — 2026-05-08

### paste.lol wikilink support
- `[[note]]` wikilinks in weblog posts now resolve to paste.lol URLs when the linked note has `paste_url` or `paste_id` frontmatter (i.e. it's been published as a paste)
- Resolution priority in `resolveWikilinks`: weblog slug → paste URL → plain text
- If `pastebinBaseUrl` is set in settings, links are built from `pastebinBaseUrl + paste_id`; otherwise falls back to the stored `paste_url` directly

### paste.lol custom domain setting
- Added `pastebinBaseUrl` to `PastebinSettings` (defaults to `""`)
- New "Paste base URL" field in Settings tab under paste.lol section — same pattern as the existing "Weblog base URL" setting
- The paste toggle now calls `this.display()` so the settings section shows/hides correctly when toggled

### paste publisher respects custom domain
- `PasteBinPublisher` now accepts `pastebinBaseUrl` as a constructor argument
- `paste_url` written to frontmatter after publishing uses the custom domain if set, otherwise falls back to `https://username.paste.lol`
- This means the frontmatter `paste_url` is always a correct, shareable link

### Weblog wikilinks — page URL fix
- `[[note]]` links pointing to a note with `type: page` in frontmatter no longer get the date-based path prefix (e.g. `/2026/05/08/`) applied — pages resolve to `base/slug` directly since they live at the root on weblog.lol

### Housekeeping
- Fixed trailing comma in `versions.json` that was breaking the version-bump script
- Bumped version to 2.6.0 via `npm version`

---

## Post-release fixes — 2026-05-08

### some.pics — alt text and caption pre-fill
- `resolveImageFromContext()` now captures the existing alt text from `![alt text](url)` markdown syntax and passes it to the upload modal as a pre-fill — no more losing alt text you already wrote
- If image brackets are empty `![](url)`, alt text field starts blank
- Checks the line immediately after the image for `*italic caption text*` (single asterisks) and pre-fills the description field with the plain text — matches Eric's CSS convention for image captions
- GPT alt text generation is now opt-in: removed auto-generation on submit, added a "Generate" button next to the alt text field (only shown when a ChatGPT API key is configured)

### paste.lol — publish any file type without fenced code block
- Removed hard requirement for content to be wrapped in a fenced code block
- Non-markdown files (`.css`, `.sh`, `.js`, etc.) now publish their raw content directly
- Markdown files with a fenced block still use the block content as before; markdown files without one now fall back to the full body rather than throwing a silent error

### Template confirm modal — correct button labels
- `confirmTemplateAction()` shared modal was always showing "Delete" regardless of the action
- Added a `confirmLabel` parameter: overwriting the main template shows "Update", overwriting a named template shows "Overwrite", deleting shows "Delete"
