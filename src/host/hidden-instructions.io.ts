/**
 * The instruction files inside HIDDEN folders (`.github/CLAUDE.md`), for the
 * hand-edit check alone. The ordinary walk stays out of a dot-directory no
 * declared name spells, so a compiled file there was never compared with its
 * stamp (#1619).
 *
 * Only the hand-edit check may use this list: it judges files that carry a
 * testbud stamp, so a tool's cache or a vendored copy without one says nothing.
 *
 * Never into `node_modules`, and never into another checkout: a folder with its
 * own `.git` (`.claude/worktrees/x`) is a copy of a repository, and its files
 * are judged when `lint` runs there. A symbolic link is left out too: its
 * target is judged at its own path, or is not in this repository.
 *
 * TODO(#1620): goes once the adapter discovers its instruction files itself.
 */
import { existsSync, lstatSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { globSync } from "glob";

import type { IgnoreCandidate, IgnoreTest } from "../core/file-view.js";

/** Whether a folder on the way to `rel` starts with a dot. */
function underHiddenFolder(rel: string): boolean {
  return rel
    .split(sep)
    .slice(0, -1)
    .some((segment) => segment.startsWith("."));
}

/** Absolute paths matching `patterns` below a hidden folder of `dir`. */
export function hiddenInstructionFiles(
  dir: string,
  patterns: readonly string[],
  excludes: IgnoreTest,
): readonly string[] {
  const skipFolder = (p: IgnoreCandidate): boolean =>
    basename(p.fullpath()) === "node_modules" ||
    (p.fullpath() !== dir && existsSync(join(p.fullpath(), ".git")));
  return globSync([...patterns], {
    cwd: dir,
    absolute: true,
    dot: true,
    nodir: true,
    ignore: {
      ignored: (p) => excludes.ignored?.(p) ?? false,
      childrenIgnored: (p) =>
        (excludes.childrenIgnored?.(p) ?? false) || skipFolder(p),
    },
  })
    .filter((abs) => underHiddenFolder(relative(dir, abs)))
    .filter((abs) => lstatSync(abs).isFile())
    .sort((a, b) => a.localeCompare(b));
}
