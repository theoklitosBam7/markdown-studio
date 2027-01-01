#!/usr/bin/env bash

set -euo pipefail

dmg_dir="${1:?}"
version="${2:?}"

if [[ -z "${TAP_TOKEN:-}" ]]; then
  echo "TAP_REPO_TOKEN secret is not set." >&2
  echo "Set the secret to a PAT with repo scope for theoklitosBam7/homebrew-tap to enable automatic cask updates." >&2
  exit 1
fi

if [[ ! -d "$dmg_dir" ]]; then
  echo "No DMG directory found at $dmg_dir" >&2
  exit 1
fi

expected_asset="Markdown.Studio-${version}-arm64.dmg"
dmg_file=""
while IFS= read -r -d '' candidate; do
  candidate_name="${candidate##*/}"
  if [[ "${candidate_name// /.}" == "$expected_asset" ]]; then
    dmg_file="$candidate"
    break
  fi
done < <(find "$dmg_dir" -type f -name '*.dmg' -print0)

if [[ -z "$dmg_file" ]]; then
  echo "No $expected_asset installer found in $dmg_dir" >&2
  exit 1
fi

tap_dir="${RUNNER_TEMP:?}/homebrew-tap"
git clone --depth 1 https://github.com/theoklitosBam7/homebrew-tap.git "$tap_dir"

sha256="$(sha256sum "$dmg_file" | awk '{print $1}')"
cask_file="$tap_dir/Casks/markdown-studio.rb"

if [[ ! -f "$cask_file" ]]; then
  echo "Cask file not found at $cask_file" >&2
  exit 1
fi

sed -e "s/^  version \".*\"/  version \"${version}\"/" \
  -e "s/^  sha256 \".*\"/  sha256 \"${sha256}\"/" \
  -e "s/^  depends_on macos: .*/  depends_on macos: :sequoia/" \
  "$cask_file" > "$cask_file.tmp"
mv "$cask_file.tmp" "$cask_file"

# Without this line, Homebrew installs the app on a macOS version that cannot open it.
if ! grep -q '^  depends_on macos: :sequoia$' "$cask_file"; then
  echo "The cask has no minimum macOS version to update." >&2
  exit 1
fi

cd "$tap_dir"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A

if git diff --cached --quiet; then
  echo "No changes to commit"
  exit 0
fi

git commit -m "Update markdown-studio to ${version}"
git remote set-url origin "https://x-access-token:${TAP_TOKEN}@github.com/theoklitosBam7/homebrew-tap.git"
git push origin HEAD:main
