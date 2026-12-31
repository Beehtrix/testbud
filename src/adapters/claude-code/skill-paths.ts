/**
 * The folders a plugin manifest and a marketplace file name, by repo-relative
 * path. The manifest is testbud's to read (`LoadInput.plugin`), the marketplace
 * file is read here. A file that is missing, broken or of another shape names
 * none: what is wrong with it is another check's to say.
 *
 * 🔴 NO `remeda` AND NO SCHEMA LIBRARY HERE: a compiled hook loads the layout
 * this is part of.
 */
import { posix } from "node:path";

import type { LoadInput, RepositoryInput } from "../../entries/harness/kit.js";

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

/** The path or paths `value` lists, below `root`, without those Claude Code refuses. */
function pathsIn(value: unknown, root: string): readonly string[] {
  const items: readonly unknown[] = Array.isArray(value) ? value : [value];
  return items
    .filter((v): v is string => typeof v === "string")
    .filter(isTaken)
    .map((v) => folder(posix.join(root, v)));
}

/** `path` without the slash it may end with. */
const folder = (path: string): string =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

/** The manifest's key for skills, which a marketplace entry takes too. */
const skillsKey = ({ layout }: RepositoryInput): string =>
  layout.manifestSurfaces?.skill?.key ?? "skills";

type Kind = "skill" | "agent" | "command";

/** The files and folders the manifest of the plugin at `root` names for `kind`. */
export function listedByManifest(
  { plugin }: LoadInput,
  root: string,
  kind: Kind = "skill",
): readonly string[] {
  const at = plugin(root);
  return at.kind === "plugin" ? at.named[kind] : [];
}

/** The files of `kind` the plugin at `root` brings. */
export function filesOfPlugin(
  { plugin }: LoadInput,
  root: string,
  kind: Kind,
): readonly string[] {
  const at = plugin(root);
  return at.kind === "plugin" ? at.files[kind] : [];
}

/** Whether `folder` has a plugin manifest, refused or not. */
export const hasManifest = ({ plugin }: LoadInput, folder: string): boolean =>
  plugin(folder).kind !== "none";

/**
 * Whether the repository is a plugin: by its own manifest, by one of the
 * `plugins` its marketplace lists, or by what else says so. The one answer.
 */
export const isPluginHere = (
  input: LoadInput,
  plugins: readonly string[],
): boolean =>
  hasManifest(input, "") ||
  plugins.includes(".") ||
  input.pluginBy !== undefined;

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
      skills: pathsIn(entry[skillsKey(input)], plugin),
    })),
  );
  return {
    plugins: named.map((n) => n.plugin),
    skills: named.flatMap((n) => n.skills),
  };
}
