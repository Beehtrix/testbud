/**
 * Which files of a declared folder a harness loads, and which folder a path
 * belongs to. The loader and the classifiers read both answers here, so a
 * folder's suffix cannot count for one of them and not for another.
 *
 * Pure: every answer is about a path.
 */
import { foldersOf, stemIn } from "./layout-lists.js";
import type { FileFolder } from "./layout-files.js";
import {
  SESSION_SKILL_FILE,
  sessionSkillDirs,
  skillDiscoveryOf,
  type PluginLayout,
  type SurfaceKind,
} from "./layout.js";

/** The kinds of folder whose files the loader reads into its file map. */
export type LoadedKind = SurfaceKind | "rule";

const lastSegment = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

/** Whether the harness loads `rel`, a path inside `folder`, as one of `kind`. */
export const isLoadable = (
  kind: LoadedKind,
  folder: FileFolder,
  rel: string,
): boolean =>
  kind === "skill"
    ? lastSegment(rel) === SESSION_SKILL_FILE
    : stemIn(folder, rel) !== null;

/**
 * Whether `rel` is a markdown file that `folder` holds and the harness does not
 * read, because files there are named with another suffix (`.mdc`,
 * `.instructions.md`). A script beside them is a helper, not a refused file.
 */
export const isRefusedMarkdown = (
  kind: LoadedKind,
  folder: FileFolder,
  rel: string,
): boolean =>
  kind !== "skill" && rel.endsWith(".md") && !isLoadable(kind, folder, rel);

/** A folder a harness reads one kind of file from. */
export interface KindFolder {
  readonly kind: LoadedKind;
  readonly folder: FileFolder;
}

/**
 * What the harness calls the skill, agent, command or rule at `rel` inside
 * `folder`; `null` for a file that is none, only material of the entry it is in.
 *
 * The folder says the kind and the layout how deep an entry may sit, so a
 * `commands/` inside a skill holds no command. It takes the path INSIDE the
 * folder on purpose: a whole path would be searched for folder names again.
 */
export function entryNameIn(
  layout: Pick<PluginLayout, "skillDiscovery">,
  { kind, folder }: KindFolder,
  rel: string,
): string | null {
  if (kind === "skill") {
    const dirs = sessionSkillDirs(rel, skillDiscoveryOf(layout));
    return dirs === null ? null : (dirs.at(-1) ?? lastSegment(folder.dir));
  }
  const stem = stemIn(folder, rel);
  if (stem === null) return null;
  return kind === "agent" ? stem.replaceAll("/", ":") : lastSegment(stem);
}

/** A path under a declared folder, split there. */
export interface InFolder {
  readonly folder: FileFolder;
  /** The path inside the folder. */
  readonly rel: string;
}

/** The folder of `kind` at the repository root that `path` is in. */
export function rootFolderHolding(
  layout: PluginLayout,
  kind: LoadedKind | "output-style",
  path: string,
): InFolder | null {
  const folder = foldersOf(layout, kind).find((f) =>
    path.startsWith(`${f.dir}/`),
  );
  return folder === undefined
    ? null
    : { folder, rel: path.slice(folder.dir.length + 1) };
}
