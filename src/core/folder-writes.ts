/**
 * What a confined run changed in the folders its `writable` option added.
 * `filesWritten` covers the folder the run starts in; these are the rest, and
 * a folder nobody could list says so, so a write check is never passed on a
 * folder it did not look at.
 *
 * Pure.
 */
import { isAbsolute, relative } from "node:path";

import { futureArm } from "./future.js";

/**
 * One folder of the `writable` option after a run: the files that were created
 * or changed in it, or why they could not be listed. A minor release may add a
 * kind, which `"~future"` stands for: keep a `default`.
 *
 * @public
 */
export type FolderWrites =
  | {
      readonly kind: "watched";
      /** The folder, absolute. */
      readonly dir: string;
      /** Absolute paths created or changed while the run was going, sorted. Another program's writes there count too. */
      readonly files: readonly string[];
    }
  | {
      readonly kind: "unwatched";
      /** The folder, absolute. */
      readonly dir: string;
      readonly why: string;
    }
  | { readonly kind: "~future"; readonly "~unconstructible": never };

/** Whether `path` is `dir` or inside it. */
export function inFolder(path: string, dir: string): boolean {
  const rel = relative(dir, path);
  return rel === "" || !(rel.split("/")[0] === ".." || isAbsolute(rel));
}

/** Every file listed in `folders`. */
export const filesElsewhere = (
  folders: readonly FolderWrites[],
): readonly string[] =>
  folders.flatMap((f) => {
    switch (f.kind) {
      case "watched":
        return f.files;
      case "unwatched":
        return [];
      case "~future":
        return futureArm(f);
    }
  });

/** A folder of `writable` whose files could not be listed. */
export type Unwatched = Extract<FolderWrites, { readonly kind: "unwatched" }>;

export const unwatchedOf = (
  folders: readonly FolderWrites[],
): readonly Unwatched[] => folders.filter((f) => f.kind === "unwatched");

/**
 * Whether `want` could name a file in `dir`: a pattern might, an absolute path
 * inside it does, and a relative path never does, since it names a file of the
 * folder the run started in.
 */
export const mayBeIn = (
  want: string | Readonly<RegExp>,
  dir: string,
): boolean =>
  typeof want !== "string" || (isAbsolute(want) && inFolder(want, dir));
