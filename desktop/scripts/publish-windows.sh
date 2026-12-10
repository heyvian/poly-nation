#!/usr/bin/env bash
set -euo pipefail

# Keep Windows packages in the distribution branch. Split each archive below
# the Git file size limit and verify the joined ZIP against one checksum.
if [[ $# != 1 ]]; then
  printf '%s\n' 'Usage: publish-windows.sh Poly-Nation-Studio-Windows-x64.zip' >&2
  exit 2
fi
source_root=$(cd "$(dirname "$0")/../.." && pwd)
archive=$(realpath "$1")
# Keep these limits aligned with the Studio updater's release channel.
part_mib=75
max_parts=8
archive_bytes=$(wc -c < "$archive")
if (( archive_bytes == 0 || archive_bytes > part_mib * max_parts * 1024 * 1024 )); then
  printf 'The Studio archive must be nonempty and fit in %d parts of %d MiB. Got %d bytes.\n' \
    "$max_parts" "$part_mib" "$archive_bytes" >&2
  exit 1
fi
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
manifest=windows-package-latest.json
download="https://raw.githubusercontent.com/heyvian/poly-nation/$branch/$tag"
if git -C "$area" cat-file -e "$parent:$tag" 2>/dev/null; then
  printf 'Version %s was already published. Use a new version.\n' "$version" >&2
  exit 1
fi
mkdir -p "$area/$tag"
split -b "${part_mib}M" -a 2 --numeric-suffixes=1 "$archive" "$area/$tag/$name.part-"
files=("$area/$tag/$name.part-"*)
test "$(cat "${files[@]}" | sha256sum | cut -d ' ' -f1)" = "$digest"
cp "$install" "$area/$tag/$setup"
printf '{"tag":"%s","digest":"sha256:%s","source":"%s","installer":"%s","parts":%d}\n' \
  "$tag" "$digest" "$commit" "$setup" "${#files[@]}" > "$area/$manifest"
cat > "$area/README.md" <<NOTICE
# Poly Nation Studio for Windows 11

Run Setup to add Studio to the Windows Start menu. Studio remembers the last opened project and can reopen it from the local cache.

[Install Studio $version for Windows x64]($download/$setup)

[Release coverage and source](https://github.com/heyvian/poly-nation/blob/main/desktop/README.md)
NOTICE
git -C "$area" add README.md "$manifest" "$tag"
tree=$(git -C "$area" write-tree --missing-ok)
if [[ "$tree" == "$(git -C "$area" rev-parse "$parent^{tree}")" ]]; then
  exit 0
fi
author=$(git -C "$source_root" var GIT_AUTHOR_IDENT)
name=${author%% <*}
email=$(printf '%s' "$author" | sed -n 's/.*<\([^>]*\)>.*/\1/p')
release=$(git -C "$area" -c user.name="$name" -c user.email="$email" \
  commit-tree "$tree" -p "$parent" -m "Publish Poly Nation Studio $version for Windows")
for file in README.md "$manifest"; do
  if git -C "$area" rev-parse --verify "$parent:$file" >/dev/null 2>&1; then
    git -C "$area" cat-file blob "$parent:$file" >/dev/null
  fi
done
GIT_NO_LAZY_FETCH=1 git -C "$area" push --no-thin origin "$release:refs/heads/$branch"
