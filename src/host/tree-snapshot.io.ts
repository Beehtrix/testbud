/**
 * A folder's files with a signature each (size and time), read before and
 * after a run to tell what it changed. A link is one entry and is never
 * followed, so a dangling link costs nothing and a link out of the tree is not
 * walked.
 */
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";

import { diffTrees } from "../core/confine.js";
import { inFolder, type FolderWrites } from "../core/folder-writes.js";
import { failure, type Failure } from "./disk-reads.io.js";

type Signature = readonly (readonly [string, string])[];

/** One entry's signature: a link by itself, a dir by its contents. */
function signatureOf(full: string, rel: string): Signature {
  try {
    const st = lstatSync(full);
    return st.isDirectory()
      ? walkTree(full, rel)
      : [[rel, `${String(st.size)}:${String(st.mtimeMs)}`]];
  } catch {
    return []; // removed mid-walk
  }
}

function walkTree(dir: string, rel: string): Signature {
  try {
    return readdirSync(dir).flatMap((name) =>
      signatureOf(join(dir, name), rel ? `${rel}/${name}` : name),
    );
  } catch {
    return [];
  }
}

/** Every file under `dir`, relative, to its signature. */
export function snapshotTree(dir: string): Readonly<Record<string, string>> {
  return Object.fromEntries(walkTree(dir, ""));
}

/**
 * The most entries a `writable` folder may hold to be listed. Measured on
 * Linux: 75,000 entries take 0.3 s warm and 1.9 s cold, twice per run.
 */
export const MAX_WATCHED_ENTRIES = 50_000;

/** What one walk may touch: what it leaves out, and how many entries. */
interface WalkLimits {
  /** Folders listed elsewhere (`filesWritten`) or testbud's own. */
  readonly skip: readonly string[];
  readonly max: number;
}

type Listing = Readonly<Record<string, string>>;

type Listed =
  | { readonly kind: "listed"; readonly files: Listing }
  | { readonly kind: "unlisted"; readonly why: string };

/** One entry, read: a folder to walk, a file's signature, or why it is neither. */
type Entry =
  | { readonly kind: "dir"; readonly children: readonly string[] }
  | { readonly kind: "file"; readonly signature: string }
  | Failure;

function entryAt(path: string): Entry {
  try {
    const st = lstatSync(path);
    if (!st.isDirectory())
      return {
        kind: "file",
        signature: `${String(st.size)}:${String(st.mtimeMs)}`,
      };
    return {
      kind: "dir",
      children: readdirSync(path).map((name) => join(path, name)),
    };
  } catch (e) {
    return failure(e);
  }
}

const tooMany = (max: number): string =>
  `it holds more than ${String(max)} files and folders, too many to list on every run`;

/** The first of `entries` that is there and refused to be read, as a reason. */
const refused = (
  entries: readonly { readonly path: string; readonly entry: Entry }[],
): string | undefined =>
  entries.flatMap(({ path, entry }) =>
    entry.kind === "unreadable"
      ? [`${path} could not be read (${entry.code})`]
      : [],
  )[0];

/** What a walk has so far. */
interface Seen {
  readonly count: number;
  readonly files: readonly (readonly [string, string])[];
}

/** The files at `paths` and below, a level at a time, or why they cannot be listed. */
function levelsFrom(
  paths: readonly string[],
  limits: WalkLimits,
  seen: Seen,
): Listed {
  const count = seen.count + paths.length;
  if (count > limits.max) return { kind: "unlisted", why: tooMany(limits.max) };
  const entries = paths
    .filter((path) => !limits.skip.includes(path))
    .map((path) => ({ path, entry: entryAt(path) }));
  const why = refused(entries);
  if (why !== undefined) return { kind: "unlisted", why };
  const files = seen.files.concat(
    entries.flatMap(({ path, entry }) =>
      entry.kind === "file" ? [[path, entry.signature] as const] : [],
    ),
  );
  const below = entries.flatMap(({ entry }) =>
    entry.kind === "dir" ? entry.children : [],
  );
  return below.length === 0
    ? { kind: "listed", files: Object.fromEntries(files) }
    : levelsFrom(below, limits, { count, files });
}

/** The files under `root` by absolute path. */
const listed = (root: string, limits: WalkLimits): Listed =>
  levelsFrom([root], limits, { count: 0, files: [] });

/** The real path, or the path as given where nothing is there yet. */
function realOf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** A folder as the caller named it, which is how its files are reported, and where it really is. */
interface Folder {
  readonly dir: string;
  readonly real: string;
}

/** The files that differ, under the folder's own name. */
const changedIn = (
  { dir, real }: Folder,
  [was, now]: readonly [Listing, Listing],
): readonly string[] =>
  diffTrees(was, now).map((file) => join(dir, relative(real, file)));

/**
 * What was written in a folder since `was`, or why that cannot be said. A
 * folder that could not be listed before the run is not walked again.
 */
function writesIn(
  folder: Folder,
  was: Listed,
  limits: WalkLimits,
): FolderWrites {
  const { dir } = folder;
  if (was.kind === "unlisted") return { kind: "unwatched", dir, why: was.why };
  const now = listed(folder.real, limits);
  if (now.kind === "unlisted") return { kind: "unwatched", dir, why: now.why };
  const files = changedIn(folder, [was.files, now.files]);
  return { kind: "watched", dir, files };
}

/** The folders of `dirs` no other one holds, each once. */
const outermost = (dirs: readonly Folder[]): readonly Folder[] =>
  dirs.filter(
    ({ real }, i) =>
      !dirs.some((o, j) => (o.real === real ? j < i : inFolder(real, o.real))),
  );

/**
 * List `dirs` now; the returned call lists them again and says what changed.
 * `skip` names the folders whose writes are reported elsewhere.
 */
export function watchFolders(
  dirs: readonly string[],
  {
    skip,
    max = MAX_WATCHED_ENTRIES,
  }: Partial<WalkLimits> & Pick<WalkLimits, "skip">,
): () => readonly FolderWrites[] {
  const limits = { skip: skip.map(realOf), max };
  const before = outermost(dirs.map((dir) => ({ dir, real: realOf(dir) })))
    .filter(({ real }) => !limits.skip.some((s) => inFolder(real, s)))
    .map((folder) => ({ folder, was: listed(folder.real, limits) }));
  return () => before.map(({ folder, was }) => writesIn(folder, was, limits));
}
