#!/bin/bash
# Builds SmarTag as a normal Mac app and puts it in your Developer folder
# (~/Developer by default; set SMARTAG_DEST=/somewhere/else to change it).
# Your tags, notes, settings and kDrive sign-in stay where they are
# (~/Library/Application Support/SmarTag) — the app uses the same folder as `npm start`.
set -e
cd "$(dirname "$0")/.."
DEST="${SMARTAG_DEST:-$HOME/Developer}"

if ! command -v npm >/dev/null 2>&1; then
  echo "✗ Node.js is missing. Install the LTS version from https://nodejs.org, then run this again."
  exit 1
fi

echo "→ 1/4  Getting the parts (first time: a few minutes)…"
npm install --no-audit --no-fund

echo "→ 2/4  Building SmarTag.app…"
rm -rf dist
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dir
APP="$(ls -d dist/mac*/SmarTag.app | head -1)"
[ -d "$APP" ] || { echo "✗ Build failed: SmarTag.app not found in dist/"; exit 1; }

echo "→ 3/4  Installing into ${DEST}…"
pkill -x SmarTag 2>/dev/null || true
sleep 1
mkdir -p "$DEST"
rm -rf "$DEST/SmarTag.app"
cp -R "$APP" "$DEST/"
xattr -cr "$DEST/SmarTag.app"
codesign --force --deep --sign - "$DEST/SmarTag.app" >/dev/null 2>&1 || true # local signature so macOS lets it start
rm -rf /Applications/SmarTag.app 2>/dev/null || true # no second copy left behind

echo "→ 4/4  Starting SmarTag…"
open "$DEST/SmarTag.app"
echo "✓ Done. SmarTag is in $DEST (drag it to the Dock to keep it there)."
