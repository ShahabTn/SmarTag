<p align="center"><img src="docs/brand/svg/smartag-rounded.svg" width="112" alt="SmarTag logo"></p>

<h1 align="center">SmarTag</h1>

<p align="center"><i>One line, one gold point — your pictures get meaning.</i></p>

A Mac app for your trading study pictures **and videos** in **kDrive**.
Nothing is synced to your Mac: the app reads kDrive over the internet and keeps only small previews.

![Start page](docs/screenshots/01-start-page.png)

- **Sessions** come from your folders (each folder inside = one session), in groups that fold (01–10, 11–20 …) and **top categories** for separate courses
- **Themes** (SMT, PSP, Daily profile …) are your own — as many as you like
- Tag with keys: select → type the theme number (`1` `2` = theme 12) or press **T** and type its name · **⌘Z** undoes
- **Zoom** pictures (wheel, pinch, + −), **videos** play inside the app; **notes** with times like `01:28:00 SMT explained` become jump links
- Search a theme (`psp`, `psp + smt`) or any word in your notes · press **?** for every shortcut
- Themes and notes are saved on your Mac, in kDrive (`_SmarTag-themes.json`) and — if you like — in Google Drive.
  That file is the **only** thing SmarTag ever writes. Pictures, videos, folders, comments and kDrive categories are never changed.
- **Export / import** everything as one JSON file; lists as PDF, Word or Excel
- **Backup check**: finds pictures and videos missing in your Google Drive backup

---

## Install (Mac) — full app in ~/Developer

You need **Node.js** (LTS) from [nodejs.org](https://nodejs.org) once.

1. Get **smartag.zip** — from the folder [`download/`](download/) here on GitHub (open `smartag.zip` → **Download raw file**),
   or the one you were sent. It lands in *Downloads*.
2. Paste this into **Terminal**:

```bash
osascript -e 'quit app "SmarTag"'; mkdir -p ~/Developer && cd ~/Developer && rm -rf smartag && unzip -q "$(ls -t ~/Downloads/smartag*.zip | head -1)" && cd smartag && npm install && npm run install-app
```

It quits a running SmarTag, unpacks the source to `~/Developer/smartag`, builds **SmarTag.app**, puts it in
**~/Developer** and starts it (drag it to the Dock to keep it there). The first time takes a few minutes.
Another folder: put `SMARTAG_DEST=/some/path` in front of `npm run install-app`.
**To update:** get the new smartag.zip and run the same line again.

### Or build a .dmg installer

Same folder, same unpacking — the build output (`dist/`: the .dmg, `builder-debug.yml`, `mac-arm64`, …) stays inside `~/Developer/smartag`,
and a copy `SmarTag.dmg` is put next to the source:

```bash
osascript -e 'quit app "SmarTag"'; mkdir -p ~/Developer && cd ~/Developer && rm -rf smartag && unzip -q "$(ls -t ~/Downloads/smartag*.zip | head -1)" && cd smartag && npm install && CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist && cp dist/*.dmg ./SmarTag.dmg && open ~/Developer/smartag
```

Open `SmarTag.dmg` and drag SmarTag to Applications. It is not code-signed: the first time, right-click the app → Open.

- Your tags, notes, folders and settings are kept (they live in `~/Library/Application Support/SmarTag`, not in the app).
- If macOS asks *"SmarTag wants to use your confidential information stored in 'SmarTag Safe Storage'"* → **Always Allow**
  (that is your encrypted kDrive sign-in). If it asks for the kDrive token again, paste it — your tags are not affected.
- The app is built on your Mac and signed only locally (not by Apple). If macOS still says it can't be opened:
  right-click SmarTag in ~/Developer → **Open** → **Open** (once).
- With git signed in to GitHub you can skip the zip — install / update straight from here:
  `git clone https://github.com/ShahabTn/SmarTag.git ~/Developer/SmarTag-src 2>/dev/null || git -C ~/Developer/SmarTag-src pull; bash ~/Developer/SmarTag-src/scripts/install-mac.sh && open -R ~/Developer/SmarTag.app`
- Where things are: the app → `~/Developer/SmarTag.app` · the build → `~/Developer/smartag/dist` · your tags, settings, backups → `~/Library/Application Support/SmarTag` (`open ~/Library/Application\ Support/SmarTag`)

### Portable (run without installing)

Runs SmarTag straight from the `~/Developer/smartag` folder (no built app) and opens that folder in Finder:

```bash
osascript -e 'quit app "SmarTag"'; mkdir -p ~/Developer && cd ~/Developer && rm -rf smartag && unzip -q "$(ls -t ~/Downloads/smartag*.zip | head -1)" && cd smartag && npm install && open ~/Developer/smartag && npm start
```

Next time just: `cd ~/Developer/smartag && npm start`. Installed and portable use the same tags and settings.

### First start: kDrive API token (once)

1. Go to **manager.infomaniak.com** and sign in
2. Profile (top right) → **Developer** → **API tokens**
3. **Create a token**, application "Default application", add the scope **drive**
4. Copy the token, paste it into SmarTag → pick your kDrive → open folders until you're in the folder that
   *contains* the sessions (e.g. **01_Pictures (1-30)**) → **Use this folder**

More folders later: **Settings → Library → Your folders** — *Choose on my Mac…* (folders synced by the kDrive app;
SmarTag uses the same folder in kDrive, so tags stay intact), *Choose in kDrive…* or *Choose in Google Drive…*.

---

## Screenshots

| | |
|---|---|
| ![Session with tagged pictures](docs/screenshots/02-session.png) **A session** — select pictures, type a theme number | ![Large view](docs/screenshots/03-large-view.png) **Large view** — zoom, themes, notes; the right panel hides |
| ![One theme everywhere](docs/screenshots/04-theme.png) **One theme everywhere** — all PSP pictures from every session | ![Shortcuts](docs/screenshots/05-shortcuts.png) **All shortcuts** — press `?` |
| ![Settings: library](docs/screenshots/06-settings-library.png) **Settings → Library** — folders, top categories, session groups | ![Start page with categories](docs/screenshots/09-start-categories.png) **Start page** with top categories |
| ![Accounts](docs/screenshots/07-accounts.png) **Accounts** — kDrive and Google Drive side by side | ![Export and import](docs/screenshots/08-export-import.png) **Export & import** — JSON backup, PDF/Word/Excel lists |

*(Screenshots use made-up example charts.)* · Logo and colours: [`docs/brand/`](docs/brand/)

---

## Using it

| Do this | How |
|---|---|
| Select pictures | Click · Shift-click for a range · ⌘A for all |
| Tag / untag | Type the theme number (two digits quickly = 10, 11 …), or **T** + name + Enter. Again = remove. ⌘Z = undo |
| Theme buttons | Hidden by default (fewer accidents) — *Show tag buttons* brings them back |
| Theme layout | The small switch next to THEMES: chips · 2 columns · list |
| Videos | Double-click to play · Space play/pause · ← → 5 s · Shift+← → previous/next · *+ Add current time* in notes |
| Open large | Double-click a picture, or the ⤢ button |
| In the large view | ← → next picture · 1–9 toggle theme · **R** copy themes from the previous picture · Esc close |
| Zoom a picture (large view) | 🔍 − / + at the top · mouse wheel or pinch · **+ / −** keys · drag to move · double-click = 2.5× / back · **0** = fit |
| Hide the right panel (large view) | **» Hide panel** at its bottom · **«** on the right edge brings it back |
| Note for a session | Right-click it in the left column · opens locked (reading) — click the lock to edit · ✎ = has a note · top categories get a note in Settings |
| Start page | Opens first · click the logo or free space on the left to return · **▶ Continue** = last session |
| All shortcuts | Press **?** |
| Themes also in Google Drive | Settings → Advanced → *Also save to Google Drive* (My Drive / SmarTag) |
| Session groups | Sessions fold into groups (01–10, 11–20 …, Videos). Click a group to open/close it. Own rules: **Settings → Session groups** |
| Colours of themes | Settings-style page **+ New / Edit**: click a theme's dot to change its colour · *Theme colours* hides colours you don't want or adds your own |
| Lost kDrive / new drive | **Settings → Backup & copies → Reconnect tags** (finds files again by folder + name or name + size) · *Automatic copy outside kDrive* keeps your tags safe in a folder you choose |
| Wider left column | Drag its right edge |
| See one theme everywhere | Click it on the left, or type it in the search box |
| Combine themes | Search `psp + smt` |
| Pictures with no theme | **Untagged** on the left |
| Manage themes | **+ New / Edit** next to THEMES |
| New pictures or sessions | **↻ Refresh** (only changed sessions are re-read) |

## Backup check: kDrive ↔ Google Drive

Settings → **Backup check** (click the header to open it) compares a kDrive folder with its copy in Google Drive and lists:
🔴 files **missing in Google Drive** · 🟠 files with a **different size** · ⚪ files **only in Google Drive**.
The result is shown in the app. Read-only on both sides — nothing is copied, changed or deleted.

### Google Drive — one-time setup (about 5 minutes)

Google only lets an app read your Drive with a "client ID" that you create yourself:

1. Open **console.cloud.google.com** and sign in with the Google account that has your backup.
2. Top left: project menu → **New project** → name it `SmarTag` → **Create**, and select it.
3. Search bar: **Google Drive API** → **Enable**.
4. Menu → **Google Auth Platform** (older name: *OAuth consent screen*) → **Get started**:
   app name `SmarTag`, your email, Audience **External**, your email again → **Create**.
5. **Audience** → *Publishing status* → **Publish app** → confirm.
   *Important:* if it stays in "Testing", Google signs you out every 7 days.
6. **Clients** → **Create client** → Application type **Desktop app**, name `SmarTag` → **Create**.
   Copy the **Client ID** and **Client secret**.
7. SmarTag → **Settings** → **Backup check** → paste both → **Save** → **Sign in with Google**.
8. In the browser Google shows *"Google hasn't verified this app"* — that is normal, it is your own app:
   **Advanced** → **Go to SmarTag** → allow *"See and download all your Google Drive files"* (read-only — SmarTag cannot change or delete anything). Only if you later switch on *Also save to Google Drive*, Google asks once more for *"files created by SmarTag"* — that permission reaches only SmarTag's own themes file.
9. Back in SmarTag: **+ Add folder pair** → pick the kDrive folder → SmarTag finds the folder with the same name in Google Drive → confirm → **Compare now**.

### Google Drive as library (if kDrive is not available)

Settings → **Library source** → *Google Drive copy*. Add the Google folders (or *Use my backup-pair folders*).
You see the same sessions and tag the same way: themes and notes are matched by **folder + file name**.
Changes are kept on this Mac and saved to kDrive the next time you switch back to kDrive.

## Good to know

- **Exports:** Settings → *Export a list of everything you tagged* → PDF, Word or Excel (folder, file, themes, notes).
- **Speed:** Infomaniak allows about 60 requests per minute. A session with 50 new pictures
  takes about a minute to show all previews the first time; after that they come from the cache.
- **Disk use:** only previews are kept (default limit 300 MB, change it in Settings). Full pictures are never saved.
- **kDrive is never changed.** The app only reads folders and pictures. Every other kind of request is blocked in the code before it leaves your Mac. Your kDrive categories are not used or touched.
- **Your themes live on this Mac** in `~/Library/Application Support/SmarTag/themes-<drive>.json`.
- **Backups:** one per day (how things were before that day's first change) plus one right before every delete or restore, in `…/SmarTag/Backups/`. Settings → *Save a copy…* / *Restore from backup…* / *Open backups folder*.
- **Where else things are stored:** same folder — settings, the token (encrypted with your Keychain), the index and the preview cache.

## For developers

```
src/main/kdrive.js     kDrive API client (rate-limited queue, listing, thumbnails + disk cache, Mac path → kDrive folder)
src/main/gdrive.js     Google Drive client (read; writes only SmarTag's own themes file with drive.file)
src/main/themes.js     your themes + which files have them + notes, stored locally, with backups, JSON import/merge
src/main/sync.js       keeps the themes file in kDrive (and Google Drive) up to date — newest wins
src/main/library.js    sessions / files index, relinking by folder + file name
src/main/compare.js    backup check kDrive ↔ Google Drive
src/main/main.js       Electron main process, IPC, kimg:// and kvid:// protocols
src/preload/preload.js bridge → window.api
src/renderer/          the window (plain HTML/CSS/JS; groups.js = session groups)
scripts/install-mac.sh build SmarTag.app and install it into ~/Developer (SMARTAG_DEST to change)
```

Tests: `npm test` (fake kDrive and fake Google APIs, incl. a 12,500-file stress test) · `node test/ui/ui.test.js` (Playwright, clicks through the UI) · `node test/ui/stress.test.js` (the window with 10,000 pictures) ·
`node test/ui/screens.js docs/screenshots` (README screenshots).

**Write lock.** kDrive: every request is GET, except one: `POST /3/drive/{id}/upload` of `_SmarTag-themes.json` as a new
version — anything else is refused in `KDrive.request()` before it leaves the Mac (`test/client.test.js` checks it).
Google Drive: GET, plus creating the folder *SmarTag* and creating/updating only SmarTag's own themes file
(`test/gsync.test.js`); Google's `drive.file` permission itself can't reach any other file.
