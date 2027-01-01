#!/bin/sh
# Packs dist/Markdown Studio.app into the release files. Run `vpr dist:mac`, which also builds the app.
set -eu
cd "$(dirname "$0")/.."

# The Homebrew cask and its update script expect these file names.
version=$(plutil -extract version raw package.json)
name="release/Markdown Studio-$version-$(uname -m)"
rm -rf release dist/dmg
mkdir -p release dist/dmg

cp -R "dist/Markdown Studio.app" dist/dmg/
ln -s /Applications dist/dmg/Applications
hdiutil create -quiet -volname "Markdown Studio" -srcfolder dist/dmg -format UDZO "$name.dmg"
rm -r dist/dmg

ditto -c -k --keepParent "dist/Markdown Studio.app" "$name-mac.zip"
ls -lh release
