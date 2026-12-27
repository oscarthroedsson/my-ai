#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
swift scripts/make-icon.swift assets/icon.png
mkdir -p work/icon.iconset
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" assets/icon.png --out "work/icon.iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" assets/icon.png --out "work/icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns work/icon.iconset -o assets/icon.icns
