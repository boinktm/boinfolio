# Memory Card Studio

The desktop editor for the Memory System portfolio. It edits the saves (projects), their articles and the media library, shows each article exactly as the site will render it, and publishes to GitHub so the live site updates.

It replaces the older Memory Card Manager in `../cms`, which still works and is left untouched.

## Install

Run the installer once:

```
studio\src-tauri\target\release\bundle\nsis\Memory Card Studio_1.0.0_x64-setup.exe
```

Or run the app without installing: `studio\src-tauri\target\release\memory-card-studio.exe`.

The first time, it looks for the site folder (the one holding `package.json` and `public/content`). If it cannot find it, pick `boinkfolio-main` when asked. Then open **Settings** and paste a GitHub token (see below).

## How it works

- **Saves** are listed on the left, in the order the site shows them. Click one to open it in a tab; open as many as you like. Drag a save up or down to reorder it (▲▼ on hover still work).
- **Everything saves to the site folder as you type** (`public/content/…`). Nothing goes live until you publish.
- **Visual editor** (the default): each save opens as a canvas styled like the site's Works window, with the code name, stickers, the 3D viewer and the article. Click any text to edit it. The article is a stack of blocks (heading, text, image, video, audio, 3D model):
  - drag a block by its **⠿** handle to move it, or use ▲▼ / duplicate / delete on the block's toolbar;
  - drag a block type from **Add block** into place, or click it to add at the end;
  - drag a tile from the **Media** panel (right) onto the page, onto an empty media block, or onto the 3D viewer;
  - drop files from Explorer straight onto the spot you want them. Dropped anywhere else they go into the library (and the end of the open article);
  - **Undo / Redo** cover structure as well as text.
- **Markdown** switches the same save to the source with a live preview, for when you want to type fast. Both views edit the same file.
- **Details** (in the right panel): placeholder shape, accent colour, file name and the virtual size. Virtual size is calculated from the article and its media unless you untick **Auto**.
- Articles support what the site can display: headings, **bold**, *italic*, images, video, audio and 3D models. In Markdown view anything else (lists, links, code, tables) is listed under the editor, because the site would show it as plain text.
- **Previews** use the site's own renderer and 3D viewer (`src/content/renderMarkdown.ts`, `src/hud/ModelViewer.tsx`), so they match the live site.
- **Preview site** runs the whole site on this computer (http://127.0.0.1:5181) with your unpublished edits.
- **Changes & publish** lists what differs from GitHub:
  - *Ready to publish*: your edits. **Publish** sends them as one commit to `main` of `boinktm/boinkfolio`, then shows when the GitHub Pages build is live. **Undo** puts one file back to the GitHub version.
  - *Newer on GitHub*: changes made elsewhere. **Get latest** brings them into the folder without touching your own edits.
  - *Changed in both places*: pick **Keep mine** or **Use GitHub's** for each file. Publishing never silently overwrites someone else's change.

Shortcuts: Ctrl+N new save, Ctrl+S save now, Ctrl+W close tab, Ctrl+B / Ctrl+I bold / italic, Ctrl+Alt+1/2/3/0 heading level (Markdown view), Escape cancels a drag.

## Media and Google Drive

GitHub Pages stops at about 1 GB and GitHub refuses single files over 100 MB, so big media belongs in Google Drive. With Drive connected, every image, video, audio file and 3D model you add uploads to a **Boinkfolio Media** folder in your Drive, is shared "anyone with the link", and is written into articles as `drive:<file id>/<name>`. The site turns that into a Google URL when a visitor opens the page.

- The **Drive / Site folder** switch (in the Media panel and library) picks where new files go. Site folder copies them into `public/content/media`, as before.
- **Media library** shows both, with a meter for the 1 GB Pages budget, which saves use each file, **→ Drive** for one file and **Move all to Drive** for everything local. Moving uploads the file, points every article and 3D slot at the Drive copy, and deletes the local file. Publish afterwards.
- **Paste a Drive link** to use a file that is already in your Drive (share it "anyone with the link" first).
- **Sync from Drive** adds files that are in the Boinkfolio Media folder but not in the library yet (for example uploaded from another computer).
- The library list is `public/content/library.json`; it is published with the rest of the content so another computer sees the same library.
- Deleting a Drive file from the library moves it to the Drive bin (restorable for 30 days); linked files are only unlisted.

### One-time Google setup

Settings → **Google Drive media storage** walks through it:

1. In https://console.cloud.google.com/apis/credentials create a project and enable the **Google Drive API**.
2. **OAuth consent screen**: External, add yourself as a test user, then **Publish app** ("In production"). Left in Testing, Google expires the sign-in every 7 days.
3. **Credentials → OAuth client ID → Desktop app**. Paste the client ID and secret into Settings and click **Save client**, then **Connect Google Drive** and approve in the browser. Studio only asks for the `drive.file` scope (files it creates). The client, the secret and the sign-in are kept in Windows Credential Manager (`memory-card-studio`), never in a file.
4. **Credentials → API key**, restricted to the Google Drive API and to the websites `https://boinktm.github.io/*`, `http://tauri.localhost/*`, `http://127.0.0.1:5181/*` (Preview site) and `http://localhost:5173/*` (`npm run dev`); Google rejects a `*` port. Paste it as the **Site API key**. It is saved in `public/content/site.json` and published, because every visitor's browser needs it to stream Drive files (3D models and audio need it; images and video fall back to Google's download links without it). It is public by design; the website restriction is what protects it. GitHub's secret scanning may flag it, which is safe to dismiss once it is restricted.

## GitHub token

Create a fine-grained token at https://github.com/settings/personal-access-tokens/new:

- Repository access: only `boinktm/boinkfolio`
- Permissions: **Contents: Read and write**, plus **Actions: Read** to see when the live site finishes updating

The token is stored in Windows Credential Manager (entry `memory-card-studio`), never in a file. If the old Memory Card Manager has a token saved, Settings offers to reuse it.

## Developing

Needs Node 22+ and Rust stable.

```
cd studio
npm install
npm test          # logic tests (sync, GitHub commits, slugs, sizes, article checks)
npm run app       # desktop app with hot reload
npm run dev       # interface only, in a browser, with an in-memory copy of the content and a simulated Drive
npm run package   # build the .exe and installer into src-tauri/target/release
```

Rust tests: `cd src-tauri && cargo test`.

The app reads the site's content types from `src/types/content.ts` and its renderer from `src/content/renderMarkdown.ts`, so a change to either shows up here on the next build.

## What it writes

Only files under `public/content/` (the Rust side refuses any other path):

- `public/content/projects.json`: the save list
- `public/content/posts/<file-name>.md`: articles
- `public/content/media/`: images, video, audio and 3D models kept in the site folder
- `public/content/library.json`: the Google Drive media library
- `public/content/site.json`: site settings (the public Drive API key)

It talks to Google only for Drive (`www.googleapis.com`, `oauth2.googleapis.com`, `accounts.google.com` in your browser), and to GitHub for publishing.
