# OMG.lol Publisher Plugin for Obsidian

Publish and manage your omg.lol presence directly from Obsidian. Write [weblog.lol](https://weblog.lol) posts and pages, [status.lol](https://status.lol) updates, [paste.lol](https://paste.lol) pastes, and [some.pics](https://some.pics) photos without leaving your vault. You can keep your /now page, profile page and status.lol bio in sync too, and share weblog posts to Mastodon.

*This plugin started out as the Status.lol plugin. Since omg.lol has a great API, it grew into a publisher for most of what omg.lol does, and there's still more that can be built out.*

**Requirements**
- An [omg.lol](https://home.omg.lol) account (a paid service) and its API key, found on your omg.lol account page
- Obsidian 1.6.6 or newer, on desktop or mobile
- Optional: a Mastodon account, for sharing weblog posts to Mastodon


## Configuration Screenshots
#### Main settings / modules enabled
![screenshot|300](screenshots/omg.lol-settings.png)

#### paste.lol settings
![screenshot|300](screenshots/paste.lol-settings.png)

#### status.lol settings
![screenshot|300](screenshots/status.lol-settings.png)

#### weblog.lol settings
![screenshot|300](screenshots/weblog.lol-settings.png)

#### some.pics settings
![screenshot|300](screenshots/some.pics-settings.png)


## Features

### Update on omg.lol (one button for everything)
The **Update on omg.lol** ribbon button (and command) updates whatever the open note already is, so you don't have to remember which button goes with which note. It checks the note's frontmatter top to bottom and the first match wins:

| If the note has… | It updates |
|---|---|
| `type: weblog` + `entry: configuration` | Weblog configuration |
| `type: Template` | Weblog template |
| `type: profile` + `entry: web` | Profile web page |
| `type: profile` + `entry: now` | `/now` page |
| `type: status` + `entry: bio` | status.lol bio |
| `statuslog:` | The status (and its weblog post, if it's published) |
| `somepics:` | The picture on some.pics |
| `paste_id:` | The paste |
| `entry:` | Weblog post or page (drafts stay drafts) |

It only updates. A note that isn't on omg.lol yet gets a message pointing to **Publish to weblog**, **Post this note to status.lol** or **Publish note to paste.lol** to create it.

### weblog.lol
- Publish new weblog posts and pages directly from Obsidian
- Update previously published posts using the saved entry ID
- Batch publish multiple posts at once
- Backdate or future-date posts with the frontmatter `date`
- Publish with tags, draft status, custom slug and page type (read from frontmatter)
- Pass a `template` frontmatter field through to the omg.lol weblog template system
- Wikilinks in the post body are turned into links to your other published posts, pages and pastes
- **Keep nested tags private**: tags with a `/`, like `Dogs/Lainey`, stay in Obsidian and aren't published (optional)
- Automatically rename notes after publishing, and organize posts into `yyyy/mm` folders (both optional)
- Import all your existing weblog posts from omg.lol into your vault, with full frontmatter; posts you already have are skipped

**Weblog frontmatter fields**
- `entry`: entry ID, written automatically on first publish and used to update the post
- `slug`: custom slug; made from the title if not set
- `title`: post title
- `date`: publish date (`YYYY-MM-DD` or `YYYY-MM-DD HH:mm`)
- `status`: `published` or `draft`
- `type`: `page` to publish as a page instead of a post
- `tags`: list of tags
- `template`: omg.lol weblog template to use for this post
- `mastodon`: link to the post's toot, written automatically (or `skip` so it's never offered)

### Share weblog posts to Mastodon
- Turn on **Mastodon** in the weblog.lol settings and connect your account with a personal access token (Mastodon → Preferences → Development → New application, with the `profile`, `write:statuses` and `write:media` scopes). The **Check** button tests the connection
- When a post first goes public, a preview opens where you can edit the toot (with a character count for your server), pick up to 4 of the post's images with their alt text, and choose the visibility. **Skip** means it won't ask again for that post
- Separate templates for posts with a title (default `{{title}} - {{link}}`) and short posts without one (default `{{content}}` and `{{link}}`). Available tokens: `{{title}}`, `{{link}}`, `{{content}}`, `{{summary}}`, `{{tags}}`, `{{hashtags}}`
- The toot's link is saved as `mastodon:` in the note and published as a `Mastodon:` line in the post's metadata, so your weblog template can link to the replies
- Only posts dated on or after the day you turn it on are offered, so editing older posts never asks. Updates, drafts, pages and batch publishing don't ask either
- **Post this weblog post to Mastodon** shares a post that's already published

### status.lol
- Post status updates to your status.lol address
- **Also post to weblog** publishes the status as an untitled weblog post tagged `Status` as well. **Share to Mastodon** then toots the weblog post, and status.lol's Respond link goes to that same toot
- Without **Also post to weblog**, **Share to Mastodon** lets status.lol cross-post as it always has
- **Create a note for each status** saves each status as its own note with its date, the `Status` tag and its status.lol link (`statuslog:`). Edit the note and the **Post to status.lol** button (or **Update on omg.lol**) sends the changes back
- **Post this note to status.lol** posts a note you've already written as a status. This is the way to post a status with a picture: upload the picture to some.pics first, so the note has `![alt](https://…)` instead of `![[image]]`
- Keep a status log note, and/or add each status to your daily note (works with the Daily Notes and Periodic Notes plugins)
- If posting fails, the status is still saved to a note so you don't lose it

### some.pics
- Upload pictures from your vault, or straight from your computer or phone's photo library with **Upload photo from this device to some.pics**
- Caption and alt text are pre-filled from the image's metadata
- **Create a note for each picture** (optional): each upload gets a note with the picture, its description, alt text and details like the date it was taken. Edit the note and the upload button sends your changes to some.pics. **Reload picture note from some.pics** pulls in changes made on the website
- **Link base URL** for picture links on your own domain (e.g. `https://pics.example.com`)
- Keep a log of uploaded pictures, so you can find them again if any go missing
- Original files stay in your vault after upload, unless you turn on **Delete after upload**
- Optionally cross-post a picture to Mastodon from the upload/edit window (off by default). Turning it off when editing removes the post from Mastodon. This uses the Mastodon account connected in your some.pics settings on omg.lol, so set that up on the omg.lol website first
- If auto-posting to Mastodon is turned on in your some.pics settings, every picture gets posted and the toggle has no effect. Turn auto-posting off on omg.lol if you want to choose per picture

### paste.lol
- Quickly create pastes from a note
- If the note has a fenced code block (e.g. ` ```javascript `), only that content is uploaded, and the rest of the note stays private
- Without a fenced block, the whole note body is used
- The paste's link is saved back into your note
- Wikilinks are turned into links before the paste is created
- **Paste base URL** for paste links on your own domain

### Wordwrap
- Off by default; turn it on under Modules and reload the plugin
- Post a note to [wordwrap.lol](https://wordwrap.lol) and update it from the same note, or publish, unpublish and delete the entry
- Optional Wordwrap-only API key, default font, and sharing to Mastodon through Wordwrap

### Other omg.lol pages and settings
- Publish your `/now` page directly from a note
- Publish your omg.lol profile web page, including optional custom CSS and HTML `<head>` content
- Update your status.lol bio, including optional custom CSS and HTML `<head>` content
- Publish your weblog configuration and templates
- Content lives in a fenced ` ```markdown ` block in your note, CSS in a ` ```css ` block, and custom head HTML in a ` ```html head ` block

**Required frontmatter to identify each note**
- `/now` page: `type: profile` and `entry: now`
- Profile web page: `type: profile` and `entry: web`
- status.lol bio: `type: status` and `entry: bio`


## Setup

1. Search for **OMG.lol Publisher** in Obsidian's Community Plugins browser and install it.
2. Enable the plugin in Settings → Community plugins.
3. Open the plugin settings and enter your omg.lol username and API key.
4. Turn on the services you want to use (status.lol, weblog.lol, some.pics, paste.lol).
5. Optional: turn on **Mastodon** in the weblog.lol settings and add your instance and access token.


## Privacy and network use

This plugin only connects to services you've set up:
- **omg.lol** (`api.omg.lol`), to publish and update your weblog, statuses, pictures, pastes and pages. Only the notes and images you choose to publish are sent.
- **Your Mastodon server**, only if you turn on Mastodon, to post toots and upload their images.

Your omg.lol API key and Mastodon access token are stored in this plugin's settings file in your vault (`.obsidian/plugins/statuslol-post/data.json`). Keep that in mind if you sync or share your vault. There's no telemetry or analytics.
