# SmarTag — changes

## 0.16.4 — smoother scrolling in the left column
- The footer (Refresh / Settings / status) and the thin resize edge of the left column now also scroll the list. Before, scrolling with the mouse over them did nothing, which felt like the list "sticking".
- While kDrive is being read, the window is redrawn at most about 3 times a second instead of for every progress message — a redraw stops a trackpad's momentum scrolling.
- The left column's content is never squeezed (the column scrolls instead); scrolling no longer chains to the page behind it; the resize edge is narrower so it does not cover the scrollbar.
- Tests: wheel over the footer scrolls the list; 40 progress messages cause fewer than 8 redraws.

## 0.16.3
- Themes page: always **3 columns** (2 only in a very narrow window).

## 0.16.2 — themes page uses the whole width
- The themes list takes the left, wide part of the page (as many columns as fit); "New theme name" with its colours and the *Theme colours* editor sit in a panel on the right. On a narrow window the panel moves above the list.

## 0.16.1 — themes page more compact
- Themes are now **3 per row, one line each** (colour dot, name, picture count). Point at a theme (or click its name) and the count turns into the eye (show/hide) and the trash icon; hidden themes are faded with a crossed-out eye. Delete still asks first, and picking a colour opens a full-width row. About 30 px per theme instead of 85 px.
- The "New theme name" box is unchanged.

## 0.16.0 — reconnect, colours, themes as cards
- **Reconnect after a lost or new drive** (Settings → Backup & copies). Every tagged file now also remembers its size next to its folder and name. *Check my tags* shows what can be found again — by folder + name, or by file name + size when the folder was renamed — what is unclear (several files fit) and what is missing. Nothing changes until you press *Reconnect*; a copy of your tags is saved first, and files that are not found keep their tags. Tests: `test/reconnect.test.js`.
- **Automatic copy outside kDrive**: choose a folder (iCloud Drive, an external disk …); SmarTag saves your tags and notes there after every change and keeps 30 days.
- **Themes page as two-column cards**: colour dot, name, picture count, an eye to show/hide and a trash icon (with a question before deleting). Click the dot to pick another colour from your palette.
- **Your own colours**: hide colours you don't want (× on a swatch, bring back any time) and add your own with a colour picker or a code like `#d4a017`. The palette is saved in the themes file (backup, JSON, Google, kDrive) and joined on import.
- **Two-column theme buttons count top to bottom**, then continue in the next column (1–14 on the left, 15–27 on the right).
- Still true: SmarTag never changes kDrive pictures, videos, folders, names, categories or comments. Its only kDrive write is `_SmarTag-themes.json`.

## 0.15.0 — checked with a big library
- **Stress tests** with far more pictures than today: `test/scale.test.js` (≈12,500 files in 204 sessions, one session with 2,500 pictures — reading kDrive with paging, tagging all at once, notes, saving and syncing a 1.2 MB themes file, another Mac loading it, JSON import, files found again by name, PDF/Word/Excel, backup check; part of `npm test`) and `test/ui/stress.test.js` (the window with 10,000 pictures: select all, tag all, undo, large view, scrolling, no page errors).
- Large view much lighter: the (hidden) grid behind it is no longer rebuilt on every ← → — 100 steps 10.7 s → about 1 s with a long list. Closing it returns to exactly the same place in the list.
- Removed the "skip drawing off-screen cards" rule from 0.14.3: it made scroll positions land wrong when the grid was redrawn.

## 0.14.5
- Video speed: one key per speed — **Shift+0 = 1×**, Shift+2 = 1.5×, Shift+3 = 2× (Shift+1 removed).
- Shortcut list checked against the code: right-click note text updated (opens locked, click the lock to edit); video hint updated.

## 0.14.4
- Fix: with a session note open, right-clicking another session now switches straight to that session's note (before, you had to press Esc first).

## 0.14.3 — lighter
- Big views (Untagged, a theme across all sessions, note search) build the first 240 pictures and add more while you scroll — instead of all ~1,900 at once. Measured with a library of your size: opening Untagged 205 → 61 ms, tagging there 289 → 44 ms, page elements 16,700 → 3,400. Select all, ← → in the large view and shift-click still cover every item.
- Cards far off screen are not drawn by the browser.
- Picture cache: keeps a running total instead of scanning the whole cache folder every 25 pictures (≈300,000 file checks during the first preload of 1,900 pictures).
- Fix: Google Drive pictures in the cache were not counted, not removed by *Clear* and not kept under the limit — one shared cache now (src/main/cache.js, test/cache.test.js).

## 0.14.2
- Note window tidier: no *Open session* button, narrower, only as tall as the note; small footer with the lock and “Locked” / “✓ Saved”. Empty notes show one grey line “No note yet” (they wrongly used the big dotted empty-page box).

## 0.14.1
- **Notes open locked (reading)**: plain text, nothing to type into. Click the lock to edit (gold frame, cursor in the text, saves while you type); click it again, press Esc or close the window to lock. Same for top-category notes in Settings.
- The note box at the top of the session page is gone — session notes live in the right-click window.

## 0.14.0
- **Notes for sessions**: right-click a session in the left column → a small note window, type anything, it saves by itself (Esc / click outside closes). Also editable under the title on the session page. ✎ marks sessions with a note; pointing at them shows the first words; start-page tiles show the first line; search finds them; *All notes* lists them first.
- Saved in the themes file (Mac, kDrive, Google Drive) and in the JSON export / import; in the Google Drive copy found by folder name.
- **Notes for top categories**: written in Settings → Library → Top categories, shown under the category on the start page (Edit link) and as ✎ in the left column.

## 0.13.2 — code check
- Fix: a note typed in the last moment before closing the window or quitting is now saved (it waited 0.7 s and could be lost).
- Fix: tags you make while SmarTag compares with kDrive at start-up are kept even if kDrive's file is newer — both are combined (nothing removed, copy saved first). Test: test/sync.test.js.
- Fix: adding or removing folders now finishes pending saves and stops the old background preview loading before the library restarts (no double loading, no late save of older themes).
- Fix: PDF / Word / Excel export in Google Drive copy mode now includes tags made in kDrive mode (matched by folder + file name) and the right folder names.
- Slim dark scrollbars everywhere instead of the white macOS default.
- Backup check: removed a leftover hint about an export that no longer exists.

## 0.13.1
- Fix: the left column no longer jumps back to the top when the window is redrawn (background refresh, saving, previews, messages). Scrollable picking lists in Settings and the shortcuts list keep their place too.

## 0.13.0
- **15 theme colours** (new: red, sky blue, indigo, sand, magenta).
- Click the gold **SmarTag** name (top left) to see all your shortcuts. The logo and free space in the left column still go to the start page.

## 0.12.4
- Bigger logo: 60 px tile in the left column (an old 26 px rule was overriding it), and the tag fills its tile — also in the Dock / Applications icon.

## 0.12.3
- Left column header like Vira / Ledger: bigger logo on the left, **SmarTag** and the folder line stacked to its right.

## 0.12.2
- Name **SmarTag** in brand gold, no point after it (new logo stays).

## 0.12.1
- **New logo** (brand “One line, one gold point”): ivory tag line, gold point as the eyelet, ink background. App icon (Dock / Applications), logo in the left column and on the first-start screen, README header.
- Name **SmarTag** in brand gold `#E8B94A` (no point); accent colour is the same gold.
- Brand files (SVG, PNG, favicon, colours) in `docs/brand/`.

## 0.12.0
- **Full install as a Mac app**: one line in Terminal unzips smartag.zip, builds SmarTag.app, puts it in Applications and starts it (`scripts/install-mac.sh`, also `npm run install-app`). Same line updates. Tags and settings are kept.
- README: install instructions, screenshots (made-up example charts; `node test/ui/screens.js` makes them).
- `download/smartag.zip` in the repository: the latest zip to download.

## 0.11.2
- **Top categories** and **Session groups** fold away like *Your folders* (remembered). Folded, the header still shows each category with its folders and sessions, how many folders are not in a category, and the group names.

## 0.11.1
- Folders picked on the Mac are remembered as such: “💻 picked on Mac” in *Your folders*, and Advanced shows how many. They are still read from the same folder in kDrive (that is correct — tags belong to the kDrive files). Picking an already-added folder on the Mac again just marks it, no duplicate.

## 0.11.0
- **Export & import JSON** (Settings → ⇅ Export & import): one file with all your themes, which picture/video has which theme, and your notes (with folder + file name). Import asks: **Add to my tags** (same theme names joined, nothing removed, a different note added below yours) or **Replace everything**. A copy of your current state is saved first. Files that got new ids are found again by folder + file name.
- Tested: switching your folders from “Choose in kDrive” to “Choose on my Mac” (both ~/kDrive and ~/Library/CloudStorage/kDrive-…) keeps every tag and note — the Mac folder is the same kDrive folder, same file ids (test/macswitch.test.js).

## 0.10.0
- **Top categories** (Settings → Library): e.g. *Sessions 1*, *Sessions 2*, *Sessions 3*. Each holds its own library folders (choose from your folders, or add new ones from the Mac). The left column and the start page show each category as a foldable heading, with its own groups inside (01–10, 11–20 … counted per category) — so session 01 of one course never mixes with session 01 of another. Folders without a category show under “Not in a category”. Without categories everything looks as before.
- **Choose in Google Drive…** in *Your folders*; the Google Drive copy folders are listed there too.
- Accounts: kDrive and Google Drive cards have the same size.
- Left column: the line under SmarTag lines up with the name.

## 0.9.0
- **Settings in tabs**: 📁 Library (folders, session groups) · 🔑 Accounts · 🛡 Backup & copies · ⬇ Export · ⚙ Advanced. The last tab is remembered. Wider boxes.
- **Accounts**: kDrive and Google Drive side by side — account, what SmarTag may do, where themes are saved, Save now, sign out. Google sign-in moved here from the backup check.
- **Session groups**: roomier rows (name, rule, settings, count, ↑ ↓ Delete on one line). New **+ New group from folders…** and **+ Add folders…** (rule *Chosen folders*): pick folders on your Mac — e.g. new ones with other names — they are added to SmarTag and everything inside goes into that group. × takes a folder out of the group.
- **Start page**: small switch next to *Continue* — session tiles or a plain dark page (remembered).

## 0.8.0
- **Start page**: the app opens with nothing selected — one tile per session (grouped like the left column) with how much is tagged, and **▶ Continue** to the last session. Click the SmarTag logo or any free space in the left column to come back here.
- **Save themes to Google Drive too** (Settings → Advanced): keeps `_SmarTag-themes.json` in *My Drive / SmarTag* as well as in kDrive. Asks Google once for the permission “files created by SmarTag” — Google lets that permission touch only SmarTag's own file; your pictures stay read-only. The app also blocks every other change before it leaves the Mac (tested).
- **All shortcuts**: press **?** (or ⌨ All shortcuts) for the full list. The hints in the large view now include Shift+1, ← → 5 s, ⌘Z and Esc.
- **Your folders** in Settings folds away (closed by default); the Choose / Re-read buttons stay visible.

## 0.7.0
- **Session groups** in the left column: fold open and closed. Default: groups of 10 by the session's leading number (01–10, 11–20 …), video-only sessions in “Videos”, the rest in “Other”. The first group and the open session's group start open; your open/closed choice is remembered.
- **Settings → Session groups**: your own rules — number range, “name contains”, picked by hand, or one per library folder. First matching rule wins; ↑ ↓ change the order. “Back to groups of 10” resets.
- **Wider left column**: drag its right edge (200–560 px, remembered).
- **Zoom** in the large view: magnifier − / + buttons with %, mouse wheel / pinch at the cursor, + − keys, drag to move, double-click 2.5×, 0 = fit. Resets on the next picture.
- **Hide the right panel** in the large view: “» Hide panel” at its bottom, « on the edge brings it back (remembered).

## 0.6.3
- **Tag lock**: the lock in place of “THEMES” (left column and viewer) stops all tagging and untagging — buttons, number keys, T, R and Undo — until you unlock it. Notes stay editable.

## 0.6.2
- Add **several folders at once**: ⌘-click several folders in *Choose on my Mac…*, or tick folders (also in different places) in *Choose in kDrive…* and press *Add N folders*.

## 0.6.1
- Fix: a removed folder could come back in the left column when it was removed while a big folder was still being read. Outdated reads are now ignored; after *Remove* the list updates right away.

## 0.6.0
- **Choose folders on your Mac** (Settings → Your folders → *Choose on my Mac…*): pick a folder synced by the
  kDrive desktop app in Finder; SmarTag uses the same folder in kDrive (same files and IDs), so tags stay intact.
  Nothing is read from the Mac.
- **Settings reorganized**: Your folders · Export · Backup check · Google Drive copy · Advanced
  (account, saving & backups, previews, disconnect). The last three fold away.
- **Hide the left column** with « at the bottom of it; » on the thin strip brings it back.

## 0.5.4
- Settings: *Backup check* and *Library source* fold away (closed by default, remembered). The folded header still shows the status, e.g. "✓ complete" or "12 missing in Google Drive".

## 0.5.3
- Fix: Google Drive folders picked by browsing were saved with an app-internal number instead of Google's folder ID, so the backup check failed with "404: File not found". Browsing now saves the real ID, and existing pairs / library folders are repaired automatically by their path.

## 0.5.2
- Backup check: the result page opens as soon as you press *Compare now*, with a big progress display (what is being read, folders so far).
- Errors stay visible on that page (red) instead of a short message; they are also printed in the terminal.

## 0.5.1
- Fix: the backup check failed with "Not connected to kDrive" while the library source was set to the Google Drive copy.

## 0.5.0
- **Google Drive as library source** (Settings → Library source): browse and tag the Google Drive copy
  when kDrive is not available. Themes and notes are matched by folder + file name; changes stay on the
  Mac and go to kDrive when you switch back (tags made in both places are merged).
- **Backup check** finds the folder with the same name in Google Drive automatically.
- Backup check result is shown in the app only (no export).
- Compact two-column **PDF export**; clearer theme counts ("3 items"); smaller Word layout.
- Sidebar text one size bigger; theme counts shown as small grey badges.
- Google permission is now read-only file access (needed for previews and video playback).

## 0.4.0
- **Word export** of tagged pictures/videos (next to PDF and Excel/Numbers).
- **Backup check kDrive ↔ Google Drive**: folder pairs; lists files missing in Google Drive,
  files with a different size, files only in Google Drive. Read-only on both sides.

## 0.3.x
- Renamed to **SmarTag**, new logo. Settings carried over from "Session Library".
- **Videos**: play inside the app (streamed from kDrive), start muted, speed 1× / 1.5× / 2×
  (buttons, Shift+0 / Shift+2 / Shift+3, S cycles).
- **Notes** on every picture/video; times like `01:28:00` become jump links; "+ Add current time";
  × removes a line (asks first); **All notes** button next to search; notes are searchable.
- Several **library folders** (pictures folder, videos folder …).
- Themes: two-digit number keys (1 then 2 = 12), **T** = find theme by name, number keys on/off switch,
  layout switch (chips / 2 columns / list), tag buttons hidden by default.
- **Undo** (⌘Z or button) with confirmation right next to the Undo button.
- Click the picture = select, click the grey area = open.
- Colored sessions per library folder.
- PDF / Excel export of everything tagged.

## 0.2.0
- Themes and notes saved on the Mac **and** in one file in kDrive (`_SmarTag-themes.json`) —
  the only thing the app writes to kDrive. New Mac = connect and everything is back.
- Daily backups on the Mac plus a copy before every delete/import.
- Pictures found again by folder + name if their kDrive ID changes (copy / re-upload).
- Faster, sharper previews; background preloading.

## 0.1.0
- First version ("Session Library"): kDrive connection by API token, sessions = folders,
  own themes, tagging, search by theme, viewer.
- After an incident with kDrive categories being changed, the app was made strictly
  **read-only for kDrive** — categories, comments, pictures and folders are never changed.
