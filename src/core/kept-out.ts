/**
 * Files a checkout lacks ON PURPOSE: what a `.gitignore` keeps out of git, and
 * a local file made from a committed template beside it. The dead-reference
 * detector (`./instruction-references.ts`) asks this module before it calls a
 * path dead, because a pointer to such a file is right on the author's machine
 * and absent everywhere else. Pure: the `.gitignore` text and the listing are
 * handed in.
 *
 * Git's pattern rules come from the `ignore` package, never from here: the test
 * holds the answer to what real `git check-ignore` says.
 */
import ignore from "ignore";

import type { DirListing } from "./instruction-imports.js";
import { memoized } from "./memoized.js";

/** Where the `.gitignore` files are: its text in a repo-relative directory (`""` is the root). */
export interface KeptOutTree {
  /**
   * The text of the `.gitignore` in a repo-relative directory, or `undefined`
   * when it has none.
   */
  readonly gitignore: (dir: string) => string | undefined;
}

/** The repo-relative directory of `path` (`""` for a file at the root). */
export const dirOf = (path: string): string => {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
};

/** The directories above `path`, nearest first, ending with the root `""`. */
export function ancestors(path: string): readonly string[] {
  const dir = dirOf(path);
  return dir === "" ? [""] : [dir, ...ancestors(dir)];
}

/** What a path is when it is judged: git reads `build/` as a directory only. */
export type PathKind =
  | "file"
  | "dir"
  /** Not known (nothing is there to look at): kept out when either reading is. */
  | "either";

/** Whether the repository's `.gitignore` files keep a repo-relative path out of git. */
export type IsKeptOut = (path: string, kind: PathKind) => boolean;

/**
 * Reads like git, on every platform alike: letter case counts (the library's
 * default is to fold it), and no path is refused by its shape.
 */
const AS_GIT = { ignorecase: false, allowRelativePaths: true } as const;

/** `path` as seen from `dir`, a directory above it. */
const relativeTo = (dir: string, path: string): string =>
  dir === "" ? path : path.slice(dir.length + 1);

/**
 * {@link IsKeptOut} over the tree's `.gitignore` files, by git's two rules for
 * several of them: nothing under an ignored directory comes back, and otherwise
 * the nearest file with an opinion decides. One file's patterns and negations
 * are the `ignore` package's to read. `.git/info/exclude` and a user's global
 * excludes are not asked: they are one machine's, and a finding is not.
 *
 * One limit: the package judges a path together with the folders above it, one
 * file at a time. So where a deeper `.gitignore` brings back a folder a higher
 * one ignores, what is in that folder still reads as kept out: a missed
 * finding, never a wrong one.
 *
 * Each file is parsed once and each directory judged once, for the life of the
 * returned function.
 */
export function keptOutBy(tree: KeptOutTree): IsKeptOut {
  const patterns = memoized((dir) =>
    ignore(AS_GIT).add(tree.gitignore(dir) ?? ""),
  );
  const matched = (path: string, slash: "" | "/"): boolean =>
    ancestors(path)
      .map((dir) => patterns(dir).test(relativeTo(dir, path) + slash))
      .find((said) => said.ignored || said.unignored)?.ignored ?? false;
  const dirOut = memoized((dir): { readonly out: boolean } => ({
    out: dir !== "" && (dirOut(dirOf(dir)).out || matched(dir, "/")),
  }));
  return (path, kind) =>
    (kind !== "file" && dirOut(path).out) ||
    dirOut(dirOf(path)).out ||
    (kind !== "dir" && matched(path, ""));
}

/**
 * The marks a committed template of a local file carries: `pr-decisions.md` is
 * filled from `pr-decisions.template.md`, `.env` from `.env.example`.
 */
const TEMPLATE_MARKS: readonly string[] = [
  ...["template", "example", "sample", "dist", "tmpl"],
];

/**
 * Whether `path`'s directory holds a template of it (`<stem>.<mark>.<ext>` or
 * `<name>.<mark>`): the file is made from it locally and is absent from a
 * checkout on purpose.
 */
export function hasTemplateSibling(path: string, list: DirListing): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const [stem, ext] =
    dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  const names = new Set(list(dirOf(path)).map((e) => e.name));
  return TEMPLATE_MARKS.some(
    (m) => names.has(`${stem}.${m}${ext}`) || names.has(`${name}.${m}`),
  );
}
