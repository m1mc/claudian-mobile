#!/usr/bin/env bash
# Merge the newest upstream release tag into main. This fork numbers its releases
# independently, so version fields keep the fork's value. Any other conflict or a
# failed check stops the run before main changes; merge that release by hand.
set -euo pipefail

upstream="${UPSTREAM_URL:-https://github.com/Charlesxiaomi/claudian-mobile.git}"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
# A separate namespace: both repositories use bare version numbers as tags.
git fetch --quiet --no-tags "$upstream" '+refs/tags/*:refs/upstream/tags/*'

latest="$(git for-each-ref --format='%(refname:lstrip=3)' refs/upstream/tags |
  grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)"
[ -n "$latest" ] || { echo "::error::No upstream release tag found"; exit 1; }
upstream_ref="refs/upstream/tags/$latest"
if git merge-base --is-ancestor "$upstream_ref" HEAD; then
  echo "Upstream $latest is already merged"
  exit 0
fi

echo "Merging upstream $latest"
git merge --no-ff --no-commit "$upstream_ref" || true
base="$(git merge-base HEAD "$upstream_ref")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for file in package.json package-lock.json manifest.json versions.json; do
  git ls-files --unmerged -- "$file" | grep -q . || continue
  git show "HEAD:$file" > "$work/ours"
  git show "$base:$file" > "$work/base"
  git show "$upstream_ref:$file" > "$work/theirs"
  # Keeps clean upstream edits; only the conflicting lines take the fork's side.
  git merge-file -p --ours "$work/ours" "$work/base" "$work/theirs" > "$file"
  git add "$file"
done
conflicts="$(git diff --name-only --diff-filter=U)"
if [ -n "$conflicts" ]; then
  echo "::error::Upstream $latest conflicts with the fork in: ${conflicts//$'\n'/, }"
  exit 1
fi

npm ci
npm run typecheck
npm run lint
npm test
npm run build
git commit --quiet -m "chore(sync): merge upstream $latest"
git push origin HEAD:refs/heads/main
