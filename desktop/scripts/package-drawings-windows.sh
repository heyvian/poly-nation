#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 ]]; then
  printf '%s\n' 'Usage: package-drawings-windows.sh output-directory' >&2
  exit 2
fi
root=$(cd "$(dirname "$0")/../.." && pwd)
destination=$(realpath -m "$1")
mkdir -p "$destination"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
bundle="$stage/Poly Nation Drawings"
mkdir -p "$bundle/generator/desktop/viewer"
(
  cd "$root/desktop/baker"
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 ${GO_BIN:-go} build -trimpath \
    -ldflags='-s -w -H windowsgui -X main.windowsDrawings=yes' -o "$bundle/Poly Nation Drawings.exe" .
)
cp -R "$root/"{index.html,favicon.png,Design_Rationale.html,Design_Record.html,src,assets,tools,references} "$bundle/generator/"
cp "$root/desktop/viewer/version.txt" "$bundle/generator/desktop/viewer/"
cp -R "$root/desktop/licenses" "$bundle/"
cat > "$bundle/Start here.txt" <<'NOTICE'
Poly Nation Drawings for Windows 11 x64

Extract the full archive, then open Poly Nation Drawings.exe.
Keep the generator folder beside the application. Microsoft Edge WebView2
is required and is normally installed with Windows 11.

The app opens in Drawings. Use Files & export to open a saved Poly Nation
project and keep its drawing settings. SVG and Print / PDF work from the
sheet toolbar. The app keeps a separate local drawing session.
NOTICE
archive="$destination/Poly-Nation-Drawings-Windows-x64.zip"
(
  cd "$stage"
  zip -q -r "$stage/release.zip" 'Poly Nation Drawings'
)
mv "$stage/release.zip" "$archive"
sha256sum "$archive"
