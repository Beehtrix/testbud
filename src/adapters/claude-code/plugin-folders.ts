/**
 * What Claude Code reads from the folders a plugin has at its root: `skills/`,
 * `agents/` and `commands/`.
 *
 * It reads them only of a plugin (2.1.358, held by
 * `../../loading-oracle.binary.test.ts`). In any other repository an `agents/`
 * is a folder like `docs/`, so what is in it is reported and never graded. The
 * root is a plugin when it has a manifest, its own or the vendor-neutral one,
 * when a marketplace lists the root itself, or when the repository's owner says
 * so with a root of `.`. A marketplace file alone says nothing: its plugins are
 * mostly in other folders.
 *
 * 🔴 NO `remeda` HERE: a compiled hook loads the layout this is part of.
 */
import { posix } from "node:path";

import type {
  DiscoverInput,
  FoundSurface,
  SurfaceSources,
} from "../../entries/harness/kit.js";
import { hasManifest, listedByMarketplaces } from "./skill-paths.js";
import { claudeCodeSkillDepth } from "./skill-depth.js";

type Kind = keyof SurfaceSources;

/** The folders of one kind, a plugin's and the project's own. */
const dirsOf = (
  { layout }: DiscoverInput,
  kind: Kind,
  scope: "project" | "plugin",
): readonly string[] =>
  (layout.surfaces[kind] ?? [])
    .filter((f) => f.scope === scope)
    .map(({ dir }) => dir);

const isUnder =
  (path: string) =>
  (dir: string): boolean =>
    path.startsWith(`${dir}/`);

/** Whether the repository itself is a plugin, by its own word or a marketplace's. */
const isPlugin = (input: DiscoverInput, plugins: readonly string[]): boolean =>
  hasManifest(input, "") ||
  plugins.includes(".") ||
  input.pluginBy !== undefined ||
  input.roots.includes(".");

/** Whether `path` is in a plugin of its own below `dir`: listed, or with a manifest. */
const isInPluginOf = (
  input: DiscoverInput,
  plugins: readonly string[],
  { path, dir }: { readonly path: string; readonly dir: string },
): boolean =>
  plugins.some(isUnder(path)) ||
  posix
    .relative(dir, posix.dirname(path))
    .split("/")
    .map((_, n, folders) => posix.join(dir, ...folders.slice(0, n + 1)))
    .some((folder) => hasManifest(input, folder));

/**
 * Whether `path` is a file of the project's own folder under its other name: a
 * link the lister followed and counted once. A copy is listed at both paths, so
 * the project's own path is among the listed ones and this one is just a copy.
 */
const isProjectFile = (
  input: DiscoverInput,
  kind: Kind,
  { path, dir }: { readonly path: string; readonly dir: string },
): boolean =>
  dirsOf(input, kind, "project")
    .map((own) => posix.join(own, posix.relative(dir, path)))
    .some(
      (own) =>
        !input.listed.some((f) => f.entry.path === own) &&
        input.repo.read(own) !== null,
    );

const whyLeft = (dir: string, { layout }: DiscoverInput): string =>
  `Claude Code reads ${dir}/ only in a plugin, and this repository is none: add ${layout.manifests.map((m) => m.path).join(" or ")}, or set "roots": ["."] for ${layout.name} in .testbudrc.json to have it read anyway`;

/** `found` with the files of a folder nothing loads marked so. */
function leaveOrdinaryFolders(
  kind: Kind,
  found: readonly FoundSurface[],
  input: DiscoverInput,
): readonly FoundSurface[] {
  const { plugins } = listedByMarketplaces(input);
  if (isPlugin(input, plugins)) return found;
  const dirs = dirsOf(input, kind, "plugin");
  return found.map((f): FoundSurface => {
    const { path } = f.entry;
    const dir = dirs.find(isUnder(path));
    if (f.kind === "not-loaded" || dir === undefined) return f;
    const at = { path, dir };
    return isInPluginOf(input, plugins, at) || isProjectFile(input, kind, at)
      ? f
      : { kind: "not-loaded", entry: f.entry, why: whyLeft(dir, input) };
  });
}

/** What Claude Code loads of each kind, for `experimental_sources`. */
export const claudeCodeSources: SurfaceSources = {
  skill: {
    discover: (input) =>
      leaveOrdinaryFolders("skill", claudeCodeSkillDepth(input), input),
  },
  agent: {
    discover: (input) => leaveOrdinaryFolders("agent", input.listed, input),
  },
  command: {
    discover: (input) => leaveOrdinaryFolders("command", input.listed, input),
  },
};
