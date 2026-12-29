/**
 * What a repository keeps inside a plugin's manifest folder, and which of it a
 * session has: what the harness was found to load, and what a marketplace names,
 * the folder itself or files in it. Which folders lose something is
 * `./core/stranded-folders.ts`.
 */
import type { FileView } from "./core/file-view.js";
import type { PluginLayout } from "./core/layout.js";
import { strandedFolders } from "./core/stranded-folders.js";
import { namesFile } from "./manifest-surfaces.js";
import { offeredPlugins } from "./marketplace.js";
import { join, relative } from "./posix-path.js";

/** What is asked about one manifest folder. */
interface Folder {
  /** Relative to the view's root. */
  readonly dir: string;
  /** The files found to load, relative to the view's root. */
  readonly loaded: readonly string[];
  readonly isExcluded: (path: string) => boolean;
}

/** The folders in the manifest folder `dir` that no session loads. */
export function strandedIn(
  view: FileView,
  layout: PluginLayout,
  { dir, loaded, isExcluded }: Folder,
): readonly string[] {
  const { root } = view;
  const offered = offeredPlugins(view, layout);
  const listings = offered
    .filter((plugin) => plugin.dir === root)
    .map(({ entry }) => namesFile(layout, { listing: entry, root }));
  const isNamed = (file: string): boolean =>
    listings.some((names) => names(join(root, file)));
  const files = view
    .glob(`${dir}/**/*`, { cwd: root, dot: true, nodir: true })
    .filter((file) => !isExcluded(join(root, file)));
  return strandedFolders(layout, {
    dir,
    files,
    loaded: [...loaded, ...files.filter(isNamed)],
    pluginRoots: offered.map((plugin) => relative(root, plugin.dir)),
  });
}
