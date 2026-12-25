# SmarTag — changes

## Unreleased

- Settings → Bags: every bag is a box with its lines inside. Drag folders onto a line or a box; the ones without a bag wait on top.
- Removed: the backup check (kDrive ↔ Google Drive comparison). The Google Drive copy of your library and saving themes to Google Drive stay as they were.

## 0.37.1

- Linking a picture: when nothing is typed, the search window lists all your folders. Click a folder to see its pictures as thumbnails and click one to link it (arrow keys and Enter work too, Backspace goes back). Typing still searches everywhere.

## 0.37.0

- Related pictures (in the picture panel): **+ Link** opens a search (tag, folder, file name or takeaway words), with an optional short label. The link shows on both pictures; click it to jump there, **Back** returns.
- **+ From Mac** adds a picture that is not in SmarTag: either remember where it is on this Mac, or keep a small copy (about 600 px) inside `_SmarTag-themes.json`. Click it to see it large.
- Lock and scan buttons one step bigger.
- Nothing is written to your folders; links and copies live only in `_SmarTag-themes.json`.

## 0.36.3

- Picture panel: one scale. Headings 11 px, all other text 13 px, buttons and boxes the same height, icons and number badges the same size. Boxes no longer shrink in a short window.

## 0.36.2

- The Takeaway box now has the same height and corners as the Find a tag box.

## 0.36.1

- Picture panel tidied: one type size, one chip size (28 px), one box height; headings all alike. The tags on the picture are smaller. "All tags" has only the small-chips and two-column layouts (no single column).

## 0.36.0

- New side panel for a picture or video: the tags on it are shown large at the top, then a one-line **Takeaway** (saved in `_SmarTag-themes.json`, shown on the card and found by search), then **Add a tag** (find box, a row of your usual tags, and "All tags" folded away until you open it), then your Notes box as before.
- Nothing in your pictures, categories or folders is touched. Old notes and tags are unchanged. To go back, use the 0.35.1 folder you kept (see README).

## 0.35.1
- Persian text is now set in Vazirmatn everywhere: the notes boxes, the help window, notes on pictures and videos, theme names. The font file (Arabic-script letters only, about 48 KB, SIL Open Font License) is inside the app, so it works offline and on any Mac. Latin letters keep their own font.

## 0.35.0
- In the large viewer, type a tag in “Find a tag…” and press Enter: the tag goes on the picture, the box empties, and the cursor stays there for the next tag. Press Enter again on the same tag to take it off. Tags match by name or by number.
- New look “Paper” next to Dark and Light (Settings, top right): cream paper, dark ink, gold, soft green and red, the same palette as the Lexicon app. Your theme colours are darkened a little when written as text so they stay readable on cream. The Dark look is unchanged.
- Under the hood every colour in the stylesheet is now a named variable, which is what makes extra looks possible.

## 0.34.4
- When a list mixes several sessions (a theme, ★ Important, ? Questions, Untagged, a notes search), every picture now shows its folder name next to its file name, like the large viewer does. Inside one session the cards stay as they were.

## 0.34.3
- The frame around the search button (⌘K and the magnifier) is gone. The small ⌘K key stays.

## 0.34.2
- The search pop-up now lists all your themes when the box is empty (it stopped after the first 10), in the same order as the left column. You no longer need to remember a tag name.
- New buttons under the search box: All · Themes · Sessions · Views. Press one, or press Tab (Shift+Tab goes back), to see only that kind, so a long tag list never hides the sessions.

## 0.34.1
- The search button now shows its shortcut, ⌘K, to the left of the magnifier. The name and the button are a little tighter so both fit in the normal left column; on a very narrow column the name shortens with “…” instead of overlapping.

## 0.34.0
- The search is now a small button beside the SmarTag name (⌘K still works). The row at the top of every page is gone, so pictures and titles start higher.
- The line under the name (the folder path) is gone, and the logo is one step smaller (60 → 52 px). The logo itself is unchanged.
- In the bottom row of the left column, the ▦ filter symbol was replaced by Notes (with the note count on it). The ★ Important, ? Questions and ◌ Untagged pages, and the start page, are one ⌘K away, with their counts shown in the pop-up.
- When the left column is folded away, the thin strip now has a search button and a Notes button above the » button.

## 0.33.0
- New search pop-up. The wide search bar at the top is now one small "Search ⌘K" button, which gives the page more room. Press ⌘K (or click the button) and type: themes, sessions, the ★ / ? / ◌ views, All notes and the start page are found as you type.
- Everything the old bar did still works: "psp" or "psp + smt" gives a first row "Pictures with PSP + SMT"; a word that is no theme searches your notes and file names. Enter opens the highlighted row, ⇧Enter always searches the notes, Esc or ⌘K closes it.
- The pop-up only finds and opens things: it never changes a tag, a note or a file.

## 0.32.1
- The logo dot is red while SmarTag is reading or saving, instead of blue: wait for green before you trust what is on screen. A failure now turns the tag itself red as well, so it can never be mistaken for loading.
- The fold button is twice the width of the plain ones beside it.

## 0.32.0
- The bottom row of the left column went from nine things to six. The three counts (★ important, ? questions, ◌ untagged) are now one symbol: press it and a small card lets you pick one, with the count beside each. The symbol then wears that mark and colour, so you can see at a glance that the list is filtered.
- The status light moved into the gold dot of the SmarTag logo: green saved · blue working · gold waiting · red something failed. Hovering it still tells the whole story.
- The fold button is wider and easier to hit, and the gear is bigger inside the same box.
- Chips layout only: a small "Find a tag…" box above the tags. Type a few letters or a number. Esc empties it, a second Esc closes the picture.

## 0.31.0
- The chips layout now lists the themes A to Z, and every theme keeps the number it already had. Typing a number still hits the same theme it always did, in every layout. The other three layouts keep your own order.
- New: Q marks a picture or video as a question — something still unclear that you want to come back to. It works like ★ important and the two are independent.
  - Q on a selection, or the small ? under the star on the picture.
  - A blue ? chip on the picture and in its tag row.
  - ? Questions in the topics row shows only the questions of that session.
  - A ? count at the bottom left opens every question in the whole library.
  - Both the English shortcuts and the Persian help list it.

## 0.30.0
- The Persian help (click SmarTag, top left) is rewritten in plain language: what the app is for, what each part of the screen does, the bottom row button by button, tagging, the star, pictures, videos, notes, search, arranging the library, and why your files stay untouched.
- The help window reads better: gold headings, roomier lines, and the English shortcuts no longer squeezed into narrow columns.

## 0.29.0
- Code check-up: no undefined names, no broken buttons, no unhandled calls between the window and the app; the kDrive and Google Drive write locks are proven by tests.
- Fix: double-clicking a video to zoom no longer starts and stops it on the way (a single click still plays / pauses).
- Fix: a time could read "NaN:NaN" before a video knew its length.

## 0.28.2-test.1
- Check-up: no undefined names or syntax errors in the app code; all tests pass.
- Faster redraw of video cards (the "stopped at" positions are read once, not per card).
- Notes page: a filter with no results says so ("No notes on videos yet.") instead of showing an empty page.

## 0.28.1-test.1
- The fold symbol moved from the tag card to the bottom row, between the tag symbol and the green dot (gold while the themes are folded).

## 0.28.0-test.1
- Video: the volume percentage shows in the middle of the video when you press ↑ ↓ (or mute).
- Video: zoom like pictures (wheel, pinch, double-click, drag, zoom buttons). SmarTag's own player bar stays at the bottom while you zoom; click the video to play / pause.
- Video: SmarTag remembers where you stopped (this Mac only), continues there next time, and the video's card says "stopped at 37:43 / 01:02:10".

## 0.27.0-test.1
- Video: ← → jump 10 seconds (was jumping far more, because the player added its own jump on top); ↑ ↓ change the volume in steps of 10 % (remembered). Listed in the shortcut page.

## 0.26.3-test.1
- The fold triangles on the start page and on the session page are now the same size, colour and position.

## 0.26.2-test.1
- "Topics in this session" sits in front of the picture count on the same line (▾ Topics in this session: | 49 pictures · Jan 3, 2026); chips open on their own row below.

## 0.26.1-test.1
- "Topics in this session" stays in the same place when hidden or shown (under the title, left); the triangle is bigger.

## 0.26.0-test.1
- Notes page: three columns; video cards carry the blue arc like the video folders.
- "Topics in this session" can be hidden with the small triangle (remembered; it opens by itself while you have pictures selected).

## 0.25.0-test.1
- Mouse wheel scrolls the tag list in the left column again (it was being taken by the column behind it).
- Videos have no scan icon and no "suggested from text" block.
- Notes page: pills All / Videos / Pictures.
- Start page: click a level or category name to fold or unfold it (remembered).
- Removed the grey shortcut hint line under the pictures; the shortcut page has it all.

## 0.24.0-test.1
- Tag symbol in the bottom row opens a small card with the lock, the four layouts and + New / Edit. The column keeps more room for your folders; the symbol shows a lock while tags are locked.
- Notes page is compact: two columns of small cards, small thumbnails, one-line session notes.
- Settings → Library: the source SmarTag reads from now has a yellow frame; the "Signing out…" line is gone (it is in Accounts).

## 0.23.0-test.1
- The whole bottom of the left column is one row now: ★ important, ◌ untagged, a status dot, refresh, the Settings gear and the fold arrow. The bar with the lock, the four view buttons and + New / Edit is unchanged.
- The status dot is green when everything is saved, blue while SmarTag reads or saves, amber while it waits, red when something is wrong. Hover it for the full text. When it is not green, a line above the row says what is going on.
- The opened themes list takes at most a third of the column height and scrolls inside, so your folders keep the room. The fold button works as before.
- The shortcut page knows the I key (important), in English and in the Persian help, and the line below the pictures mentions it too.

## 0.22.1-test.1
- ★ Important is the first chip in "Topics in this session". Click it to see only the important pictures of that session, click again to see all.
- An important picture shows a small yellow ★ before its tags.
- Video folders: a blue bar at the left edge and a play icon before the name on the start page; in the left column only the left edge gets the blue arc. The rest of the row stays as it is.
- Light or dark: one small button at the end of the Settings tabs. It applies at once and is remembered. Pictures and videos keep their own colours.

## 0.22.0-test.1
- ★ Important: your own mark, next to the themes but not one of them. Press i on the selected pictures (or in the big picture), or click the star on a picture.
- Each folder says how many are important — "3 tagged · 5 important" on the start page, ★5 on the left — and an "Important" row in the left column lists them all.
- A folder that holds only videos has its own colour, on the start page and in the left column, so videos and pictures are told apart at a glance.
- The mark is saved in the themes file like everything else, so it travels to kDrive and Google Drive. Nothing in your folders changes.

## 0.21.1-test.2
- The big box with a button for every theme is gone, with its show/hide button.
- The themes above the pictures do the tagging now: select pictures, click a theme up there. With nothing selected a theme opens its own page, as before.
- A theme that is not yet used in the session: press T and type a few letters.
- The number keys work as they always did.

## 0.21.0
- SmarTag is installed into ~/Developer instead of /Applications (set SMARTAG_DEST to pick another folder), and the install line unpacks the source there too.
- The themes file is saved in your main folder from now on, not in a session folder deep inside the library. An older copy found elsewhere is read once, then saving moves home; you can delete the old one in kDrive yourself.
- Lines inside a bag look like option E: a dashed rule with the name in the middle and a triangle that hides what is under it.
- Bags are put in the order you want: drag a bag onto the strip between two bags, at any level.
- ⌘Z in Settings takes back the last bag change — a wrong drag, a rename, a removed bag or line. There is an Undo button next to "+ New bag" as well.
- A folded bag is really folded: one row, so the next bag is right under it. "Fold all" folds and opens them all, and what you fold is remembered.
- The note on a bag is only a quiet "✎ add a note" line until you use it, and the note box and its lock are now the same height.
- The themes, Untagged and + New / Edit stay at the bottom of the left column; only your bags and folders scroll.
- The × on the folders in the left column is gone. A folder is removed in Settings → Library → Your folders, nowhere else.
- A folder you have not put in a bag is no longer shown in the left column. (Before you make your first bag, your folders are still the list, so the app is never empty.)
- The shortcuts window opens only by clicking the word SmarTag itself; the space beside it no longer does.
- A bag can hold lines: press ― in Settings next to a bag, name the line or leave it empty, and drag the folders that belong under it. Remove the line and its folders stay in the bag.
- Notes works both ways: press it to see everything with notes, press it again to come back to the page you were on.
- The start page shows the session tiles side by side again, the way it was.
- Categories are gone; your bags are here. In Settings → Library you make a bag, name it yourself, and put bags inside bags as deep as you like. Folders and sessions are dragged into any bag.
- Nothing is invented any more. No "Other", no "New group", no extra "Folders" level. The left column shows your bags, the bags inside them, and your own folders inside those — exactly as you built them.
- Every bag is renamed in Settings by typing over its name, and each one can carry a note that shows on the start page and as ✎ in the left column.
- A bag is deleted with 🗑; its folders go back to the pool and nothing is lost.
- "Build from my folders" fills the bags from your real folder tree in one click, and asks first.
- The old rule groups are deleted for good.

## 0.19.0-test.1
- The help window has two halves: how to use SmarTag in Persian on the left, the shortcuts on the right. It opens by clicking the name SmarTag; the space beside it still goes to the start page.
- Settings → Library: the rules box is gone and "Top categories" is now "Folder categories". Without rules of your own, your folders are the grouping in the left column.
- Settings → Advanced: the reading box is gone. The reading symbol stays with the pictures.
- A category no longer repeats the level folder inside itself: the bag is the level, so you see the picture and lecture folders straight away.
- Every folder in a category can be hidden and shown on its own, not only the whole library folder.
- Picking one of the three layouts opens the themes again when they are folded, and the folded themes show no extra line, only the four buttons.
- "Num keys" is now just "Keys", so the reading symbol has room.
- Esc (or ← Back) leaves the notes page and the untagged page.

## 0.18.6-test.1
- There is no group called "Other" any more. Sessions that fit no rule are simply shown in their own folders, and the start page calls that block "Folders".
- Every folder row in the left column folds and unfolds again. It never worked before, because folding looked the row up among the rules, where a folder is not.
- The start page has a "← Back" button that takes you to where you came from.

## 0.18.5-test.1
- "Other" in the left column is no longer a flat heap: those sessions are shown in their own folders, foldable level by level, exactly as they sit in the drive.
- The level folder is kept in the categories panel too, so a bag shows 01_Level 01 with its picture and lecture folders under it, instead of starting one level too deep.
- Sessions in the left column can be dragged into another order; the order is remembered per list.

## 0.18.4-test.1
- A full category no longer pushes the ones below off the screen: each bag keeps its own height and scrolls inside, and ▾ folds a bag to one line while still taking what you drop on it.
- While you drag, the page follows when you come near the top or the bottom, so a bag further down is reachable.

## 0.18.3-test.1
- The categories panel shows your folders as the tree they really are: the library folder, the levels and the picture folders between, then the sessions, each indented under the one above. Dragging a folder in between takes everything under it into the bag in one go.

## 0.18.2-test.1
- Top categories are bags you drag into: on the left everything not in a category, on the right your categories. Drag a folder — or open a folder and drag a single session — into a bag, drag it back to the left to take it out. Renaming, notes, order and delete stay where they were.
- Sessions in the left column are colourful again: every session keeps its own colour instead of one colour per library folder.

## 0.18.1-test.1
- The left column is back to the way it was: top categories, session groups and sessions exactly as in the released version. The drag-and-drop group tree is taken out of the screen again (its groundwork stays in the code, unused, for when we pick it up).
- Everything else from the test builds stays: the real folder shape when reading the drive, the kDrive folder window, the Brain tab, reading text in pictures, and tags that follow your files between drives.

## 0.18.0-test.1 — your folders, as a tree you can drag (taken out again in 0.18.1)
- Settings → Library → Your groups replaces "Top categories" and "Session groups". One press of "Use my folder structure" builds groups from where your folders really are, groups inside groups included, and the left column follows.
- Drag a session into a group, drag a group into another group, rename by typing. Anything not placed sits under "Not in a group" and is never lost. Rules are still there behind "Use rules instead".
- The kDrive folder picker is now a window over the app, like the Google Drive one, with Close (Esc). It no longer takes over the whole screen.
- "On my Mac" says up front that it needs kDrive (it looks up the same folder there) instead of failing with a short error after you pick.

## 0.17.3-test.1
- The folder tree really is kept now (the change in 0.17.2 never reached the file). A session is any folder that holds pictures or videos itself: your real library of 3,087 files becomes 68 sessions in their own folders instead of three huge ones.
- Folders that hold other folders are read again on every refresh, because a drive does not change their date when something changes deep inside. Picture folders that did not change are not read again.
- The cards in Settings → Brain line up: name, words and the add box sit at the same height in every card.

## 0.17.2-test.1
- A session is now any folder that holds pictures or videos itself, however deep it sits under the folder you added. Adding a whole library folder keeps your folder shape instead of throwing thousands of files into a few sessions.
- Taking out the last folder empties the library properly: the sessions of removed folders disappear from the left column instead of staying behind.
- The fourth button next to the themes folds the whole theme area away (like minimising a window) and brings it back; it no longer just shrinks the text.
- Folding "Your folders" now folds everything in it, the three source cards included.
- Signing out of kDrive or Google Drive lives only in the Accounts tab, and both now ask first.
- The search row is as wide as the boxes under it.

## 0.17.1-test.1 — tags follow your files between kDrive, Google Drive and the Mac
- Every tagged file now also stores where it lives (its folder path). The path is written down again every time SmarTag sees the file, so renaming a folder while you are connected costs nothing, and the folder it was in before is remembered too.
- Reconnect finds your files by comparing paths from the file name upwards, so it does not matter how much sits above the part you connected (a Google Drive copy one folder deeper, a renamed level folder, or a single session folder added on its own).
- When a session folder was renamed, SmarTag notices it from the files it already matched and uses it for the rest of that folder.
- The name alone is never enough when the size is known, so a tag can never jump to a same-named picture in another folder.
- The kDrive and Google Drive folder pickers now show the folders already in SmarTag, each with a × to take it out. Taking a folder out never signs you out and never touches your tags.
- Settings → Library redesigned: three cards say where a folder can come from, the disconnect links sit quietly at the bottom, and an empty library explains what to do next.
- A fourth, smallest theme layout for the left column and the picture panel; the reading switch now lives only with the pictures, not in the left column.
- You can now take out every folder, including the last one. SmarTag then asks you to pick a folder, with your kDrive connection and your tags untouched ("Keep at least one folder" is gone).
- The folder picker always has a way back ("← Back to SmarTag"), and the question window works there too.
- The panel next to a picture no longer jumps sideways when its content grows: the room for the scrollbar is always kept.
- Tags of files that are not in the current library (the videos missing on the Mac) are kept, never deleted.

 — reading text in pictures (test build, not on GitHub yet)
- New scan switch (left column, next to the lock): SmarTag reads the text in pictures **on this Mac only** and **suggests** themes as dashed chips in the viewer (click = tag, × = not this one). Nothing is ever tagged automatically.
- Suggestions come only from a dictionary: theme names, words you add (Aa on a theme card; optional "only if found twice") and the Persian letter spelling of abbreviations (TOB = تی او بی). Many words can point to one theme (TDO, TNY, TMSO → True-Open).
- "Words found" in the viewer: click a word, choose a theme, and the dictionary grows.
- Text in pictures is searchable; grey cards show ✦N when suggestions wait.
- Settings → Advanced: reader status, test on a picture, read all, stop, forget stored text.
- The automatic Persian spelling is only made for abbreviations written in capitals (TOB, PSP), not for shortened words like "Manip.", and it can be taken away with × in the Brain tab and brought back.
- The panel next to a picture always keeps the same width.
- Clearing the search box shows everything again (an empty or one-letter search no longer keeps pictures on screen).
- Settings → Brain: all words per theme (add / remove / "twice"); the picture view has one small "add a word" field instead of a long word list.
- Reading never slows the app down: it waits while pictures are loading for you, only the picture you open is read (use "Read all pictures now" for a whole library), and it stops the moment you switch it off. If Tesseract is installed on the Mac (brew install tesseract tesseract-lang) it is used, which is much faster than the built-in reader.
- Dark charts (white labels such as TOB on a black background) are turned around before reading, and the built-in reader now looks for scattered labels instead of a page of text. "Read again" in the picture view re-reads one picture.
- Scan switch no longer loses clicks while reading; label shortened to "Num keys".
- Removing a folder and disconnecting now always ask first, in a clear window that says what stays. Every folder row has Remove (also the last one), Settings → Library has "Disconnect kDrive…" and "Disconnect Google Drive…", and a × appears on a session in the left column to remove the folder it comes from.
- Before first start a copy of your themes file is saved as `.before-0.17.json`.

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
