#!/usr/bin/env bash
# Manage git worktrees for parallel HissyCal sessions — one worktree + branch per task,
# so concurrent Claude Code sessions never share (or clobber) a working tree.
#
# Worktrees are created as siblings of the repo: ../hissy-cal-<task>, branch feat/<task>.
# Deps are NOT shared across worktrees, so `new` runs `npm install` in frontend/.
#
# Usage:
#   scripts/worktree.sh new <task>   # add ../hissy-cal-<task> on feat/<task>, npm install
#   scripts/worktree.sh list         # list worktrees
#   scripts/worktree.sh rm <task>    # remove the worktree (branch kept) + prune
#
# Two dev servers collide on :5173 — run a worktree's with `npm run dev -- --port 5174`.
#
# Workflow: do the task in the worktree on feat/<task>, push it, then merge to main
# (push to main is what auto-deploys to Render). Solo work can still happen on main.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT="$(dirname "$ROOT")"

cmd="${1:-list}"
case "$cmd" in
  new)
    task="${2:?Usage: worktree.sh new <task>}"
    dir="$PARENT/hissy-cal-$task"
    branch="feat/$task"
    git -C "$ROOT" worktree add "$dir" -b "$branch"
    echo "→ installing frontend deps (not shared across worktrees)…"
    (cd "$dir/frontend" && npm install)
    echo "✓ worktree ready: $dir  (branch $branch)"
    echo "  cd $dir   # then start a session there"
    ;;
  list)
    git -C "$ROOT" worktree list
    ;;
  rm)
    task="${2:?Usage: worktree.sh rm <task>}"
    git -C "$ROOT" worktree remove "$PARENT/hissy-cal-$task"
    git -C "$ROOT" worktree prune
    echo "✓ removed worktree for '$task' (branch feat/$task kept; delete with: git branch -D feat/$task)"
    ;;
  *) echo "unknown command: $cmd"; sed -n '2,18p' "$0"; exit 1 ;;
esac
