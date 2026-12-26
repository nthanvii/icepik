#!/usr/bin/env bash
# Brings the agent skills in this repository up to date, in both folders:
# .claude/skills (Claude Code) and .agents/skills (Codex). The two copies are
# always the same.
#
#   modern-web-guidance           from its newest package on npm
#   vercel-react-best-practices   from github.com/vercel-labs/agent-skills
#   vercel-composition-patterns   from github.com/vercel-labs/agent-skills
#   variant-analysis              from github.com/trailofbits/skills
#
# AGENTS.md says when to run it. It changes files and nothing else: whoever runs
# it reads the change and commits it. Every download is checked before it is
# used. A skill that can't be fetched, or doesn't look right, stays as it was
# and is reported; the others go on, and the script then ends with an error.
# Nothing that was downloaded is run.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1

fail() { echo "NOT UPDATED: $1" >&2; exit 1; }

# check_skill <name> <folder>: is this the skill, and only text?
check_skill() {
  local odd
  [ -f "$2/SKILL.md" ] || fail "$1: its folder has no SKILL.md"
  grep -qx "name: $1" "$2/SKILL.md" || fail "$1: SKILL.md has another name"
  odd="$(find "$2" ! -type d ! \( -type f \( -name '*.md' -o -name '*.txt' -o -name '*.json' \
    -o -name '*.yaml' -o -name '*.ql' -o -name '*.svg' -o -name LICENSE \) \))"
  [ -z "$odd" ] || fail "$1: a kind of file it didn't have before: ${odd//"$2/"/}"
  # Text that a person reading the change wouldn't see.
  odd="$(node -e '
    const fs = require("fs"), path = require("path");
    const hidden = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u{e0000}-\u{e007f}]/u;
    for (const f of fs.readdirSync(process.argv[1], { recursive: true })) {
      const p = path.join(process.argv[1], f);
      if (fs.statSync(p).isFile() && hidden.test(fs.readFileSync(p, "utf8"))) console.log(f);
    }' "$2")" || fail "$1: couldn't be checked for hidden characters"
  [ -z "$odd" ] || fail "$1: hidden characters in $odd"
}

# install_skill <name> <folder> <version>: replaces both copies if they differ.
# SOURCE.md is ours, so it doesn't count as a difference.
install_skill() {
  local root changed=
  for root in .claude/skills .agents/skills; do
    diff -r -x SOURCE.md "$2" "$root/$1" > /dev/null 2>&1 || changed=1
  done
  [ -n "$changed" ] || { echo "$1: up to date"; return; }
  for root in .claude/skills .agents/skills; do
    rm -rf "${root:?}/$1"
    cp -R "$2" "$root/$1"
  done
  echo "$1: UPDATED to $3"
}

modern_web_guidance() {
  local name=modern-web-guidance dir="$work/npm" new="$work/new/modern-web-guidance" version
  mkdir -p "$dir" "$new"
  # Only these three files are kept: the skill runs the package with npx when it
  # is used, so the guides are not copied.
  (cd "$dir" && npm pack "$name@latest" --silent > /dev/null && tar -xzf "$name"-*.tgz \
    package/LICENSE "package/skills/$name/SKILL.md" "package/skills/$name/skill-version.txt") \
    || fail "$name: couldn't be fetched from npm"
  cp "$dir/package/LICENSE" "$dir/package/skills/$name/SKILL.md" \
    "$dir/package/skills/$name/skill-version.txt" "$new/" || fail "$name: a file is missing"
  version="$(tr -d '[:space:]' < "$new/skill-version.txt")"
  [[ "$version" =~ ^[0-9]{4}_[0-9]{2}_[0-9]{2}-[0-9a-f]{6,}$ ]] || fail "$name: unexpected version"
  grep -q "$version" "$new/SKILL.md" || fail "$name: SKILL.md doesn't name its own version"
  check_skill "$name" "$new"
  install_skill "$name" "$new" "$version"
}

# from_github <name> <owner/repository> <folder in it> <made by> <licence>
from_github() {
  local name="$1" repo="$2" folder="$3" clone="$work/$1" new="$work/new/$1" commit
  mkdir -p "$work/new"
  (cd "$work" && git clone --quiet --depth 1 "https://github.com/$repo" "$clone") \
    || fail "$name: couldn't be fetched from github.com/$repo"
  commit="$(git -C "$clone" rev-parse HEAD)" || fail "$name: no commit"
  [ -d "$clone/$folder" ] || fail "$name: $folder is no longer in github.com/$repo"
  cp -R "$clone/$folder" "$new" || fail "$name: couldn't be copied"
  case "$5" in
    MIT*) grep -qx "license: MIT" "$new/SKILL.md" || fail "$name: the licence is no longer MIT" ;;
    *) grep -q "^Attribution-ShareAlike 4.0 International" "$clone/LICENSE" || fail "$name: the licence changed"
       cp "$clone/LICENSE" "$new/LICENSE" ;;
  esac
  check_skill "$name" "$new"
  cat > "$new/SOURCE.md" <<END
# Where this skill comes from

- Source: https://github.com/$repo/tree/main/$folder at commit \`$commit\`
- By: $4
- Licence: $5
- Copied unchanged on $(date -u +%Y-%m-%d) by \`.github/scripts/update-skills.sh\`, which replaces it when there is a newer version. Don't edit it.

The rules for using it in ICEPik are in \`AGENTS.md\`.
END
  install_skill "$name" "$new" "$commit"
}

mit="MIT, as its \`SKILL.md\` and the source's README say. The source has no licence file."
sharealike="Creative Commons Attribution-ShareAlike 4.0 (\`LICENSE\`), not ICEPik's own licence."

pids=()
modern_web_guidance & pids+=($!)
from_github vercel-react-best-practices vercel-labs/agent-skills skills/react-best-practices \
  "Vercel, the makers of Next.js" "$mit" & pids+=($!)
from_github vercel-composition-patterns vercel-labs/agent-skills skills/composition-patterns \
  "Vercel, the makers of Next.js" "$mit" & pids+=($!)
from_github variant-analysis trailofbits/skills plugins/variant-analysis/skills/variant-analysis \
  "Trail of Bits, a security company" "$sharealike" & pids+=($!)

failed=0
for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
exit "$failed"
