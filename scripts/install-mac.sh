#!/bin/bash
# Builds SmarTag as a normal Mac app and puts it in /Applications.
# Your tags, notes, settings and kDrive sign-in stay where they are
# (~/Library/Application Support/SmarTag) — the app uses the same folder as `npm start`.
set -e
cd "$(dirname "$0")/.."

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

echo "→ 3/4  Installing into /Applications…"
pkill -x SmarTag 2>/dev/null || true
sleep 1
rm -rf /Applications/SmarTag.app
cp -R "$APP" /Applications/
xattr -cr /Applications/SmarTag.app
codesign --force --deep --sign - /Applications/SmarTag.app >/dev/null 2>&1 || true # local signature so macOS lets it start

echo "→ 4/4  Starting SmarTag…"
open /Applications/SmarTag.app
echo "✓ Done. SmarTag is in your Applications folder (drag it to the Dock to keep it there)."
