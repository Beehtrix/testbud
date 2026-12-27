/**
 * What Claude Code reads from the folders a plugin has at its root: `skills/`,
 * `agents/`, `commands/` and `hooks/`.
 *
 * It reads them only of a plugin (2.1.358, held by
 * `../../loading-oracle.binary.test.ts`). In any other repository an `agents/`
 * is a folder like `docs/`, so what is in it is reported and never graded. The
 * root is a plugin when it has a manifest, its own or the vendor-neutral one,
 * or when a marketplace lists the root itself. A marketplace file alone says
 * nothing: its plugins are mostly in other folders. A root the repository's
 * owner names is read whether or not the repository is a plugin.
 *
 * 🔴 NO `remeda` HERE: a compiled hook loads the layout this is part of.
 */
import { posix } from "node:path";

import type {
  DiscoverInput,
  FoundSurface,
  Load,
  RepositoryInput,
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
const isPlugin = (
  input: RepositoryInput,
  plugins: readonly string[],
): boolean =>
  hasManifest(input, "") ||
  plugins.includes(".") ||
  input.pluginBy !== undefined;

/** Whether `path` is in a folder the repository's owner named a root for. */
const isDeclared = (input: DiscoverInput, kind: Kind, path: string): boolean =>
  input.roots.some((root) =>
    (input.layout.surfaces[kind] ?? [])
      .map(({ dir }) => posix.join(root, dir))
      .some(isUnder(path)),
  );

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

const whyLeft = (what: string, { layout }: RepositoryInput): string =>
  `Claude Code reads ${what} only in a plugin, and this repository is none: add ${layout.manifests.map((m) => m.path).join(" or ")}, or set "roots": ["."] for ${layout.name} in .testbudrc.json to have it read anyway`;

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
    return isDeclared(input, kind, path) ||
      isInPluginOf(input, plugins, at) ||
      isProjectFile(input, kind, at)
      ? f
      : { kind: "not-loaded", entry: f.entry, why: whyLeft(`${dir}/`, input) };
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

/**
 * Which hooks Claude Code runs, for `experimental_load`. A plugin's are the
 * manifest's own, every file it names and `hooks/hooks.json`, all together; a
 * session in the repository runs the settings' alone (2.1.358, held by
 * `./hook-loading.binary.test.ts`).
 */
export const claudeCodeLoad: Load = ({ listed, ...input }) => {
  const isRead =
    isPlugin(input, listedByMarketplaces(input).plugins) ||
    input.roots.includes(".");
  const { plugin, project, notLoaded } = listed;
  if (isRead || plugin === undefined) return listed;
  const left = plugin.hooks.map(({ file }) => ({
    surface: "hook" as const,
    entry: { path: file },
    why: whyLeft(file, input),
  }));
  return { project, notLoaded: [...notLoaded, ...left] };
};
