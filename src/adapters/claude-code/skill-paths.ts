/**
 * The folders a plugin manifest and a marketplace file name for skills, by
 * repo-relative path. A file that is missing, broken or of another shape names
 * none: what is wrong with it is another check's to say.
 *
 * 🔴 NO `remeda` AND NO SCHEMA LIBRARY HERE: a compiled hook loads the layout
 * this is part of.
 */
import { posix } from "node:path";

import type { RepositoryInput } from "../../entries/harness/kit.js";

type Json = Readonly<Record<string, unknown>>;

export const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What `parse` makes of the file at `path`; an empty record when it makes nothing. */
export function recordAt(
  { repo }: RepositoryInput,
  path: string,
  parse: (text: string) => unknown,
): Json {
  const text = repo.read(path);
  if (text === null) return {};
  try {
    const value = parse(text);
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

/** Whether a normalized path stays inside its root; `..servers.json` does. */
export const staysInside = (path: string): boolean =>
  path.split("/")[0] !== "..";

/** Whether Claude Code takes a listed path: it starts with `./` and stays inside its root. */
const isTaken = (listed: string): boolean =>
  (listed === "." || listed.startsWith("./")) &&
  staysInside(posix.normalize(listed));

/** What a manifest's key lists: one path, several, or files by name (`{"a": {"source": "./a.md"}}`). */
const itemsIn = (value: unknown): readonly unknown[] => {
  if (Array.isArray(value)) return value;
  return isRecord(value)
    ? Object.values(value)
        .filter(isRecord)
        .map((named) => named["source"])
    : [value];
};

/** The path or paths `value` lists, below `root`, without those Claude Code refuses. */
function pathsIn(value: unknown, root: string): readonly string[] {
  return itemsIn(value)
    .filter((v): v is string => typeof v === "string")
    .filter(isTaken)
    .map((v) => folder(posix.join(root, v)));
}

/** `path` without the slash it may end with. */
const folder = (path: string): string =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

type Kind = "skill" | "agent" | "command";

const keyFor = ({ layout }: RepositoryInput, kind: Kind): string =>
  layout.manifestSurfaces?.[kind]?.key ?? `${kind}s`;

const mayNameFiles = ({ layout }: RepositoryInput, kind: Kind): boolean => {
  const key = layout.manifestSurfaces?.[kind];
  return key?.entries === "file-or-dir" && key.namedObject;
};

/** The files and folders the manifest of the plugin at `root` names for `kind`. */
export const listedByManifest = (
  input: RepositoryInput,
  root: string,
  kind: Kind = "skill",
): readonly string[] =>
  input.layout.manifests.flatMap(({ path, codec }) => {
    const at = posix.join(root, path);
    const manifest = recordAt(input, at, (text) => codec.parse(text));
    const value = manifest[keyFor(input, kind)];
    // Files by name are a command's to have: as agents, the plugin is refused.
    return isRecord(value) && !mayNameFiles(input, kind)
      ? []
      : pathsIn(value, root);
  });

/** Whether the manifest of the plugin at `root` has a key read in place of `kind`'s folder. */
const isFolderReplaced = (
  input: RepositoryInput,
  root: string,
  kind: Kind,
): boolean =>
  input.layout.manifestSurfaces?.[kind]?.combine === "replaces" &&
  input.layout.manifests.some(({ path, codec }) => {
    const at = posix.join(root, path);
    const manifest = recordAt(input, at, (text) => codec.parse(text));
    return manifest[keyFor(input, kind)] !== undefined;
  });

/** The files the plugin at `root` keeps `kind` in, or its manifest names instead. */
export function filesOfPlugin(
  input: RepositoryInput,
  root: string,
  kind: Kind,
): readonly string[] {
  const { layout, repo } = input;
  const own = (layout.surfaces[kind] ?? [])
    .filter((f) => f.scope === "plugin")
    .map(({ dir }) => posix.join(root, dir));
  if (!isFolderReplaced(input, root, kind))
    return own.flatMap((dir) => repo.files(dir));
  const isFileOnly = layout.manifestSurfaces?.[kind]?.entries === "file";
  return listedByManifest(input, root, kind).flatMap((place) => {
    if (place.endsWith(".md") && repo.read(place) !== null) return [place];
    return isFileOnly ? [] : repo.files(place);
  });
}

/** Whether `folder` has a plugin manifest. */
export const hasManifest = (
  { layout, repo }: RepositoryInput,
  folder: string,
): boolean =>
  layout.manifests.some((m) => repo.read(posix.join(folder, m.path)) !== null);

/** What the marketplace files name. */
interface MarketplaceFolders {
  /** Each plugin that is a folder here; `.` is the repository itself. */
  readonly plugins: readonly string[];
  readonly skills: readonly string[];
}

/** The folders the repository's marketplace files name, plugins and their skills. */
export function listedByMarketplaces(
  input: RepositoryInput,
): MarketplaceFolders {
  const entries = (input.layout.marketplaces ?? []).flatMap((path) => {
    const file = recordAt(input, path, (text): unknown => JSON.parse(text));
    const listed: readonly unknown[] = Array.isArray(file["plugins"])
      ? file["plugins"]
      : [];
    return listed.filter(isRecord);
  });
  const named = entries.flatMap((entry) =>
    pathsIn(entry["source"], "").map((plugin) => ({
      plugin,
      skills: pathsIn(entry[keyFor(input, "skill")], plugin),
    })),
  );
  return {
    plugins: named.map((n) => n.plugin),
    skills: named.flatMap((n) => n.skills),
  };
}
