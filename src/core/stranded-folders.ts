/**
 * Which folders inside a plugin's manifest folder lose something. A harness
 * reads a plugin's `skills/` and the rest at the root of the plugin, so the same
 * folder beside the manifest usually loads for nobody. Usually: a manifest or a
 * marketplace may name what is in there, and then a session has it (#1604).
 *
 * Pure: the caller says which files there are and which of them load.
 */
import { SURFACE_KINDS, type PluginLayout } from "./layout.js";
import { isLoadable, rootFolderHolding } from "./surface-files.js";

/** What a repository keeps inside its manifest folder, and what loads anyway. */
export interface ManifestFolder {
  /** The manifest folder, repo-relative, e.g. `.claude-plugin`. */
  readonly dir: string;
  /** Every file in it at any depth, repo-relative. */
  readonly files: readonly string[];
  /**
   * The files some session loads, repo-relative: a manifest or a marketplace may
   * name one that is in here (`"commands": "./.claude-plugin/commands/"`).
   */
  readonly loaded: readonly string[];
  /** The folders a marketplace offers as plugins, repo-relative. */
  readonly pluginRoots: readonly string[];
}

/** The plugin's own folder that a hook file at `path` is read from, or none. */
const hookFolderOf = (layout: PluginLayout, path: string): string | undefined =>
  (layout.hookFiles ?? [])
    .filter((h) => h.scope === "plugin")
    .flatMap((h) => {
      if (h.kind === "folder")
        return path.startsWith(`${h.dir}/`) && path.endsWith(h.suffix)
          ? [h.dir]
          : [];
      return h.path === path ? [h.path.slice(0, h.path.lastIndexOf("/"))] : [];
    })
    .at(0);

/** The folder that would make `path` load, were it at the root of a plugin. */
const loadingFolderOf = (
  layout: PluginLayout,
  path: string,
): string | undefined =>
  SURFACE_KINDS.flatMap((kind) => {
    const at = rootFolderHolding(layout, kind, path);
    return at?.folder.scope === "plugin" && isLoadable(kind, at.folder, at.rel)
      ? [at.folder.dir]
      : [];
  }).at(0) ?? hookFolderOf(layout, path);

/**
 * The folders inside the manifest folder that lose something: each holds a file
 * the harness would load at the root of the plugin, and no session loads it from
 * where it is. A folder of notes loses nothing, nor does one of scripts that a
 * hook runs by path. In a manifest folder that is itself a plugin's root every
 * folder is where it belongs.
 */
export function strandedFolders(
  layout: PluginLayout,
  { dir, files, loaded, pluginRoots }: ManifestFolder,
): readonly string[] {
  if (pluginRoots.includes(dir)) return [];
  const reached = new Set(loaded);
  const folders = files
    .filter((file) => file.startsWith(`${dir}/`) && !reached.has(file))
    .flatMap(
      (file) => loadingFolderOf(layout, file.slice(dir.length + 1)) ?? [],
    );
  return [...new Set(folders)];
}
