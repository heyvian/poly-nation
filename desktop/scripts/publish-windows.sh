#!/usr/bin/env bash
set -euo pipefail

# Keep the update manifest in the distribution branch. GitHub Releases holds
# the binary archives, which can exceed the Git repository's file size limit.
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
repository=heyvian/poly-nation
published=$(git -C "$source_root" ls-remote --exit-code origin refs/heads/main | cut -f1)
if [[ "$published" != "$commit" ]]; then
  printf '%s\n' 'Publish the source commit to main before distributing its Windows build.' >&2
  exit 1
fi
area=$(mktemp -d)
trap 'rm -rf "$area"' EXIT
git -C "$area" init --quiet --initial-branch="$branch"
git -C "$area" remote add origin "$remote"
git -C "$area" config remote.origin.promisor true
git -C "$area" config remote.origin.partialclonefilter blob:none
git -C "$area" fetch --quiet --depth=1 --filter=blob:none origin "$branch"
parent=$(git -C "$area" rev-parse FETCH_HEAD)
git -C "$area" read-tree "$parent"
name=Poly-Nation-Studio-Windows-x64.zip
setup=Poly-Nation-Studio-Setup.exe
install=$(dirname "$archive")/$setup
test -s "$install"
digest=$(sha256sum "$archive" | cut -d ' ' -f1)
previous_manifest=windows-release-latest.json
release_download="https://github.com/$repository/releases/download/$tag"
if ! gh release view "$tag" --repo "$repository" >/dev/null 2>&1; then
  gh release create "$tag" --repo "$repository" --target "$commit" --title "Poly Nation Studio $version" \
    --notes "Windows x64 update for Poly Nation Studio. See CHANGELOG.md for changes." "$archive" "$install"
fi
actual=$(curl -fLsS --retry 2 --max-time 300 "$release_download/$name" | sha256sum | cut -d ' ' -f1)
[[ "$actual" == "$digest" ]]
setup_digest=$(sha256sum "$install" | cut -d ' ' -f1)
actual=$(curl -fLsS --retry 2 --max-time 120 "$release_download/$setup" | sha256sum | cut -d ' ' -f1)
[[ "$actual" == "$setup_digest" ]]
printf '{"tag":"%s","digest":"sha256:%s","source":"%s","installer":"%s"}\n' "$tag" "$digest" "$commit" "$setup" > "$area/$previous_manifest"
cat > "$area/README.md" <<NOTICE
# Poly Nation Studio for Windows 11

Run Setup to add Studio to the Windows Start menu. Studio remembers the last opened project and can reopen it from the local cache.

[Install Studio for Windows x64]($release_download/$setup)

[Download the portable Studio $version ZIP]($release_download/$name)

[Release coverage and source](https://github.com/heyvian/poly-nation/blob/main/desktop/README.md)
NOTICE
git -C "$area" add README.md "$previous_manifest"
tree=$(git -C "$area" write-tree --missing-ok)
if [[ "$tree" == "$(git -C "$area" rev-parse "$parent^{tree}")" ]]; then
  exit 0
fi
author=$(git -C "$source_root" var GIT_AUTHOR_IDENT)
name=${author%% <*}
email=$(printf '%s' "$author" | sed -n 's/.*<\([^>]*\)>.*/\1/p')
release=$(git -C "$area" -c user.name="$name" -c user.email="$email" \
  commit-tree "$tree" -p "$parent" -m "Publish Poly Nation Studio $version for Windows")
for file in README.md "$previous_manifest"; do
  if git -C "$area" rev-parse --verify "$parent:$file" >/dev/null 2>&1; then
    git -C "$area" cat-file blob "$parent:$file" >/dev/null
  fi
done
GIT_NO_LAZY_FETCH=1 git -C "$area" push --no-thin origin "$release:refs/heads/$branch"
