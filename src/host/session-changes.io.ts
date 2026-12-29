/**
 * What git says a session changed: the machine half of `src/core/session.ts`,
 * which compares the files with what the specs expected.
 */
import { sort } from "remeda";

import { submoduleChanges, withSubmodules } from "./git-submodules.io.js";
import { git, inherited, tryGit } from "./git.io.js";

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : 1);

const lines = (out: Buffer): readonly string[] =>
  out
    .toString("utf-8")
    .trim()
    .split("\n")
    .filter((l) => l !== "");

/** Tracked files that differ from `baseRef`, a submodule changed inside included. */
function changedFiles(basePath: string, baseRef: string): readonly string[] {
  const call = inherited(basePath);
  const listed = git(call, [
    ...(["diff", "--name-only", "--no-renames"] as const),
    ...[baseRef, "--", "."],
  ]);
  const inside = submoduleChanges(call, { command: "diff", pathspec: ["."] });
  return withSubmodules(lines(listed), inside);
}

/**
 * Get files changed since a base ref (commit, branch, or HEAD~N).
 * Returns paths relative to the repo root.
 *
 * `--no-renames` keeps both source and destination paths visible (without it,
 * `git mv old.ts new.ts` would only report `new.ts`).
 *
 * Throws on git failure (e.g., invalid baseRef) so a typo doesn't silently
 * masquerade as "no changes" and suppress real findings downstream.
 */
export function gitChangedFiles(
  basePath: string,
  baseRef: string,
): readonly string[] {
  try {
    const changed = changedFiles(basePath, baseRef);
    // Its failure is non-fatal: the diff already succeeded.
    const untracked = tryGit(inherited(basePath), [
      ...(["ls-files", "--others", "--exclude-standard", "--", "."] as const),
    ]);
    return sort(
      [...new Set([...changed, ...lines(untracked.stdout)])],
      byCodeUnit,
    );
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`git diff failed for baseRef "${baseRef}": ${detail}`, {
      cause,
    });
  }
}

/** The most recent commit hash. Returns null if not a git repo. */
export function gitHead(basePath: string): string | null {
  const said = tryGit(inherited(basePath), ["rev-parse", "HEAD"]);
  return said.status === 0 ? said.stdout.toString("utf-8").trim() : null;
}
