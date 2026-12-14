#!/usr/bin/env bash
set -euo pipefail

# Godot exports the native project. Its matching release template runs the
# resulting PCK on Windows, and a small cross-compiled helper bakes project JSON.
if [[ $# != 2 ]]; then
  printf '%s\n' 'Usage: package-windows.sh windows_release_x86_64.exe output-directory' >&2
  exit 2
fi
app_root=$(cd "$(dirname "$0")/../.." && pwd)
template=$(realpath "$1")
destination=$(realpath -m "$2")
mkdir -p "$destination"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/generator/desktop/baker" "$stage/generator/desktop/viewer" "$stage/viewer"
version=$(tr -d '\r\n' < "$app_root/desktop/viewer/version.txt")
printf 'Exporting Poly Nation Studio %s\n' "$version"
tar -C "$app_root/desktop/viewer" --exclude='./.godot' --exclude='./dist' -cf - . | tar -C "$stage/viewer" -xf -
cp "$app_root/assets/site/rockies-horizon.png" "$stage/viewer/"
cp "$app_root/assets/project-credits.json" "$stage/viewer/"
cp "$template" "$stage/windows-template.exe"
printf '\ncustom_template/release="%s"\napplication/file_version="%s.0"\napplication/product_version="%s.0"\n' \
  "$stage/windows-template.exe" "$version" "$version" >> "$stage/viewer/export_presets.cfg"
${GODOT_BIN:-godot} --headless --path "$stage/viewer" --editor --import
${GODOT_BIN:-godot} --headless --path "$stage/viewer" --check-only --script res://studio.gd
${GODOT_BIN:-godot} --headless --path "$stage/viewer" --export-release "Windows Desktop" "$stage/Poly Nation Studio.exe"
(
  cd "$app_root/desktop/baker"
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 ${GO_BIN:-go} build -trimpath -ldflags='-s -w -H windowsgui' -o "$stage/poly-nation-baker.exe" .
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 ${GO_BIN:-go} build -trimpath -ldflags='-s -w -H windowsgui -X main.windowsSetup=yes' -o "$destination/Poly-Nation-Studio-Setup.exe" .
)
cp -R "$app_root/index.html" "$app_root/favicon.png" "$app_root/src" "$app_root/assets" "$stage/generator/"
cp "$app_root/desktop/viewer/version.txt" "$stage/generator/desktop/viewer/"
cp "$app_root/desktop/baker/"{scene,life,studio_host}.js "$stage/generator/desktop/baker/"
cp "$app_root/desktop/WINDOWS.txt" "$stage/README.txt"
cp -R "$app_root/desktop/licenses" "$stage/"
archive="$destination/Poly-Nation-Studio-Windows-x64.zip"
(
  cd "$stage"
  zip -q -r "$stage/release.zip" "Poly Nation Studio.exe" "Poly Nation Studio.pck" poly-nation-baker.exe README.txt generator licenses
)
mv "$stage/release.zip" "$archive"
sha256sum "$archive"
