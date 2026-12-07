#!/usr/bin/env bash
set -euo pipefail

# Keep installer binaries in the distribution branch. Source and the web app
# continue to ship from main, and each downloadable version has its own URL.
if [[ $# != 1 ]]; then
  printf '%s\n' 'Usage: publish-windows.sh Poly-Nation-Studio-Windows-x64.zip' >&2
  exit 2
fi
source_root=$(cd "$(dirname "$0")/../.." && pwd)
archive=$(realpath "$1")
branch=desktop-distribution
version=$(tr -d '\r\n' < "$source_root/desktop/viewer/version.txt")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
tag="desktop-v$version"
commit=$(git -C "$source_root" rev-parse HEAD)
remote=$(git -C "$source_root" remote get-url origin)
published=$(git -C "$source_root" ls-remote --exit-code origin refs/heads/main | cut -f1)
if [[ "$published" != "$commit" ]]; then
  printf '%s\n' 'Publish the source commit to main before distributing its Windows build.' >&2
  exit 1
fi
area=$(mktemp -d)
trap 'rm -rf "$area"' EXIT
git -C "$area" init --quiet --initial-branch="$branch"
git -C "$area" remote add origin "$remote"
if git -C "$area" ls-remote --exit-code --heads origin "$branch" >/dev/null; then
  git -C "$area" fetch --quiet --depth=1 origin "$branch"
  git -C "$area" checkout --quiet -B "$branch" FETCH_HEAD
fi
if [[ -e "$area/$tag" ]]; then
  printf 'Version %s was already published. Use a new version.\n' "$version" >&2
  exit 1
fi
name=Poly-Nation-Studio-Windows-x64.zip
setup=Poly-Nation-Studio-Setup.exe
install=$(dirname "$archive")/$setup
test -s "$install"
digest=$(sha256sum "$archive" | cut -d ' ' -f1)
mkdir -p "$area/$tag"
cp "$archive" "$area/$tag/$name"
cp "$install" "$area/$tag/$setup"
printf '{"tag":"%s","digest":"sha256:%s","source":"%s","installer":"%s"}\n' "$tag" "$digest" "$commit" "$setup" > "$area/windows-latest.json"
cat > "$area/README.md" <<NOTICE
# Poly Nation Studio for Windows 11

Run Setup to add Studio to the Windows Start menu. Studio remembers the last opened project and can reopen it from the local cache.

[Install Studio for Windows x64](https://raw.githubusercontent.com/heyvian/poly-nation/desktop-distribution/$tag/$setup)

[Download the portable Studio $version ZIP](https://raw.githubusercontent.com/heyvian/poly-nation/desktop-distribution/$tag/$name)

[Release coverage and source](https://github.com/heyvian/poly-nation/blob/main/desktop/README.md)
NOTICE
git -C "$area" add README.md windows-latest.json "$tag"
git -C "$area" -c user.name="$(git -C "$source_root" var GIT_AUTHOR_IDENT | sed 's/ <.*//')" \
  -c user.email="$(git -C "$source_root" var GIT_AUTHOR_IDENT | sed 's/.*<\([^>]*\)>.*/\1/')" \
  commit --quiet -m "Publish Poly Nation Studio $version for Windows"
git -C "$area" push origin "HEAD:refs/heads/$branch"
