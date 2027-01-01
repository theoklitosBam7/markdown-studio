#!/bin/sh
# Builds dist/Markdown Studio.app. Run `vpr build:app`, which also builds the web parts.
set -eu
cd "$(dirname "$0")/.."

app="dist/Markdown Studio.app"
icons=dist/icon.iconset
rm -rf "$app" "$icons"
mkdir -p "$app/Contents/MacOS" "$icons"

swift build -c release --product MarkdownStudio
cp "$(swift build -c release --show-bin-path)/MarkdownStudio" "$app/Contents/MacOS/"
strip -x "$app/Contents/MacOS/MarkdownStudio"
cp -R dist/resources "$app/Contents/Resources"

version=$(plutil -extract version raw package.json)
cp Info.plist "$app/Contents/Info.plist"
plutil -insert CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -insert CFBundleVersion -string "$version" "$app/Contents/Info.plist"

for size in 16 32 128 256 512; do
  sips -z $size $size icon.png --out "$icons/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z $double $double icon.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$app/Contents/Resources/icon.icns"
rm -r "$icons"

codesign --force --sign - "$app"
echo "Built $app"
