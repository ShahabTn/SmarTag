# SmarTag

A Mac app for your trading study pictures **and videos** in **kDrive**.
Nothing is synced to your Mac: the app reads kDrive over the internet and keeps only small previews.

- Add one or more **library folders** (e.g. your pictures folder and your videos folder); each folder inside = one **session**
- **Themes** (SMT, PSP, Daily profile …) are your own — as many as you like
- Tag with keys: select → type the theme number (`1` `2` = theme 12) or press **T** and type its name
- **Undo** any tag change with ⌘Z (or the Undo button that appears)
- **Videos** play inside the app; write **notes** with times like `01:28:00 SMT explained` — every time becomes a jump link
- Search a theme (`psp`, `psp + smt`) or any word in your notes
- Themes and notes are saved on your Mac **and** in one file in kDrive (`_SmarTag-themes.json`), so a new Mac gets everything back.
  That file is the **only** thing the app ever writes to kDrive — pictures, videos, folders, comments and categories are never changed.

---

## Install (Mac)

```bash
git clone https://github.com/ShahabTn/SmarTag.git ~/smartag
cd ~/smartag && npm install && npm start
```

Update later: `cd ~/smartag && git pull && npm install && npm start`

## 1. Get a kDrive API token (once)

1. Go to **manager.infomaniak.com** and sign in
2. Profile (top right) → **Developer** → **API tokens**
3. **Create a token**, application "Default application", add the scope **drive**
4. Copy the token (you'll paste it into the app)

## 2. Run the app

You need **Node.js** (LTS) from nodejs.org — install it once.

Then in **Terminal**:

```bash
cd ~/smartag                        # wherever you unzipped it
npm install                          # first time only, downloads Electron (~200 MB, outside your library)
npm start
```

Later you can add more folders in **Settings → Your folders**: *Choose on my Mac…* (Finder, for folders synced
by the kDrive app — SmarTag then uses the same folder in kDrive, so tags stay intact) or *Choose in kDrive…*.

First start: paste the token → pick your kDrive → open folders until you're in
**01_Pictures (1-30)** (the folder that *contains* the sessions) → **Use this folder**.

## 3. Make a real Mac app (optional)

```bash
npm run dist
```

You'll find a `.dmg` in `dist/`. It isn't signed by Apple, so the first time:
right-click the app → **Open** → **Open**.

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
| Start page | Opens first · click the logo or free space on the left to return · **▶ Continue** = last session |
| All shortcuts | Press **?** |
| Themes also in Google Drive | Settings → Advanced → *Also save to Google Drive* (My Drive / SmarTag) |
| Session groups | Sessions fold into groups (01–10, 11–20 …, Videos). Click a group to open/close it. Own rules: **Settings → Session groups** |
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
src/main/kdrive.js    kDrive API client — read-only (rate-limited queue, listing, thumbnails + disk cache)
src/main/themes.js    your themes + which pictures have them, stored locally, with backups
src/main/library.js   sessions / pictures / themes index
src/main/main.js      Electron main process, IPC, kimg:// image protocol
src/preload/preload.js bridge → window.api
src/renderer/         the window (plain HTML/CSS/JS)
test/                 node test/client.test.js (fake kDrive API) · node test/ui/ui.test.js (Playwright)
```

kDrive endpoints used — GET only (api.infomaniak.com): `/2/drive/init?with=drives`, `/2/drive/{id}`,
`/3/drive/{id}/files/{folder}/files`, `/2/drive/{id}/files/{file}/thumbnail`, `/2/drive/{id}/files/{file}/preview`.
`KDrive.request()` throws for any method other than GET; `test/client.test.js` checks that only GET requests ever go out.
