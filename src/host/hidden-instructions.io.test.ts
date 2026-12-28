import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { afterEach, expect, test } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../core/test-utils.js";
import { excludeSet } from "../exclude.js";
import { hiddenInstructionFiles } from "./hidden-instructions.io.js";

const made: string[] = [];
afterEach(() => {
  made.splice(0).forEach(cleanupTmpDir);
});

/** The files found in a repository holding `files`, repo-relative. */
function foundIn(
  files: readonly string[],
  exclude: readonly string[] = [],
): readonly string[] {
  const root = makeTmpDir();
  made.push(root);
  for (const f of files) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), "x");
  }
  return hiddenInstructionFiles(
    root,
    ["**/A.md"],
    excludeSet(root, exclude).globIgnore,
  ).map((abs) => relative(root, abs));
}

test("finds a declared name in a hidden folder at any depth, and no visible one", () => {
  expect(foundIn([".a/A.md", "b/.c/d/A.md", "A.md", "b/A.md"])).toEqual([
    ".a/A.md",
    "b/.c/d/A.md",
  ]);
});

test("stays out of another checkout, though the root is one", () => {
  // Guards: a worktree's `.git` is a file, a clone's is a folder.
  expect(
    foundIn([
      ".git/HEAD",
      ".a/A.md",
      ".a/w/.git",
      ".a/w/A.md",
      ".b/.git/HEAD",
      ".b/A.md",
    ]),
  ).toEqual([".a/A.md"]);
});

test("leaves out a symbolic link, such as one to a file outside", () => {
  const outside = makeTmpDir();
  const root = makeTmpDir();
  made.push(outside, root);
  writeFileSync(join(outside, "A.md"), "x");
  mkdirSync(join(root, ".a"));
  symlinkSync(join(outside, "A.md"), join(root, ".a", "A.md"));
  expect(
    hiddenInstructionFiles(root, ["**/A.md"], excludeSet(root, []).globIgnore),
  ).toEqual([]);
});

test("stays out of node_modules and of what the repository excludes", () => {
  expect(
    foundIn([".a/A.md", ".a/node_modules/p/A.md", ".x/A.md"], [".x"]),
  ).toEqual([".a/A.md"]);
});
