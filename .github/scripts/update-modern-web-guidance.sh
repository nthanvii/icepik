#!/usr/bin/env bash
# Replaces the two copies of the modern-web-guidance skill, in .claude/skills
# (Claude Code) and .agents/skills (Codex), with the files from the newest
# modern-web-guidance package on npm: SKILL.md, skill-version.txt and the
# licence. The package has one skill for every agent, so the copies are the
# same. Only those three files are kept; the skill runs the package with npx
# when it is used, so the guides are not copied.
#
# Run from the repository root. It changes files and nothing else: the
# workflow (.github/workflows/update-modern-web-guidance.yml) does the git
# and pull-request part. It stops, leaving both copies as they were, if what it
# downloaded doesn't look like the skill.
set -euo pipefail

dests=(".claude/skills/modern-web-guidance" ".agents/skills/modern-web-guidance")
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

(
  cd "$work"
  npm pack modern-web-guidance@latest --silent > /dev/null
  tar -xzf modern-web-guidance-*.tgz \
    package/LICENSE \
    package/skills/modern-web-guidance/SKILL.md \
    package/skills/modern-web-guidance/skill-version.txt
)
from="$work/package/skills/modern-web-guidance"

# What came from the network is checked before it is used.
grep -q '^name: modern-web-guidance$' "$from/SKILL.md" || { echo "SKILL.md isn't the modern-web-guidance skill" >&2; exit 1; }
version="$(tr -d '[:space:]' < "$from/skill-version.txt")"
[[ "$version" =~ ^[0-9]{4}_[0-9]{2}_[0-9]{2}-[0-9a-f]{6,}$ ]] || { echo "Unexpected skill version" >&2; exit 1; }
grep -q "$version" "$from/SKILL.md" || { echo "SKILL.md doesn't name its own version" >&2; exit 1; }

for dest in "${dests[@]}"; do
  mkdir -p "$dest"
  cp "$from/SKILL.md" "$from/skill-version.txt" "$dest/"
  cp "$work/package/LICENSE" "$dest/LICENSE"
done
echo "$version"
