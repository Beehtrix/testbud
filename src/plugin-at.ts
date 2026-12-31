/**
 * The plugin in one folder of a repository, for an adapter whose harness finds
 * plugins in more places than the root (`LoadInput.plugin`). Its manifest is
 * read by the code that reads the root's, so the two cannot differ about what a
 * manifest may say.
 */
import { foldersOf } from "./core/layout-lists.js";
import type { PluginLayout, SurfaceKind } from "./core/layout.js";
import type { PluginAt } from "./core/load.js";
import { pluginManifest, refusalOf } from "./core/plugin-manifest.js";
import type { SurfaceRepo } from "./core/surface-source.js";
import {
  isEntryAt,
  manifestOverlays,
  namedFor,
  type ManifestOverlay,
  type OverlayReaders,
} from "./manifest-surfaces.js";
import { join, relative } from "./posix-path.js";

/** Where the repository is, for paths that must be absolute to be compared. */
const REPO = "/repo";

const inRepo = (path: string): string => relative(REPO, path) || ".";

/** Why a listed path gave nothing: no one is told, so one word will do. */
type Nothing = "nothing";

const kindIn =
  (repo: SurfaceRepo): OverlayReaders<Nothing>["kindOf"] =>
  (path) => {
    if (repo.read(inRepo(path)) !== null) return "file";
    return repo.files(inRepo(path)).length > 0 ? "dir" : "missing";
  };

/** The readers a manifest's lists need, over the repository as an adapter sees it. */
function readersOver(repo: SurfaceRepo, root: string): OverlayReaders<Nothing> {
  return {
    root,
    rootName: "",
    kindOf: kindIn(repo),
    excluded: () => false,
    readDir: (dir) => ({
      files: Object.fromEntries(
        repo
          .files(inRepo(dir))
          .map((path) => [relative(dir, join(REPO, path)), ""]),
      ),
      notLoaded: [],
    }),
    readFile: (path) => {
      const text = repo.read(inRepo(path));
      return text === null ? { failure: "nothing" } : { text };
    },
    missing: "nothing",
    notAFile: "nothing",
    notADir: "nothing",
  };
}

/** What a plugin is read from. */
interface Within {
  readonly repo: SurfaceRepo;
  readonly layout: PluginLayout;
  readonly root: string;
}

/** The files of `kind` in the plugin's own folders. */
const ownFiles = (
  { repo, layout, root }: Within,
  kind: SurfaceKind,
): readonly string[] =>
  foldersOf(layout, kind, "plugin").flatMap((folder) => {
    const dir = inRepo(join(root, folder.dir));
    return repo
      .files(dir)
      .filter((path) =>
        isEntryAt(layout, { kind, folder }, relative(dir, path)),
      );
  });

/**
 * The files of `kind` the plugin brings. Text the manifest holds itself is no
 * file, so it is not among them: TODO(#1738).
 */
function broughtBy(
  at: Within,
  kind: SurfaceKind,
  {
    overlays,
    manifest,
  }: {
    readonly overlays: readonly ManifestOverlay<Nothing>[];
    readonly manifest: string;
  },
): readonly string[] {
  const overlay = overlays.find((o) => o.kind === kind);
  if (overlay === undefined) return ownFiles(at, kind);
  const { folder, combine, tree } = overlay;
  const listed = Object.entries(tree.origin)
    .filter(
      ([rel, path]) =>
        path !== manifest && isEntryAt(at.layout, { kind, folder }, rel),
    )
    .map(([, path]) => inRepo(path));
  return combine === "adds" ? [...ownFiles(at, kind), ...listed] : listed;
}

/** The plugin in `folder` of the repository, `""` for its root. */
export function pluginAt(
  { repo, layout }: Pick<Within, "repo" | "layout">,
  folder: string,
): PluginAt {
  const found = pluginManifest(layout, (path) => repo.read(join(folder, path)));
  if (found.kind === "none") return found;
  if (found.kind === "refused")
    return { kind: "refused", why: refusalOf(found) };
  const at = { repo, layout, root: join(REPO, folder) };
  const overlays = manifestOverlays(layout, found, readersOver(repo, at.root));
  const from = { overlays, manifest: join(at.root, found.path) };
  const listing = { listing: found.manifest, root: at.root };
  const byKind = <T>(of: (kind: SurfaceKind) => T) => ({
    skill: of("skill"),
    agent: of("agent"),
    command: of("command"),
  });
  return {
    kind: "plugin",
    named: byKind((kind) => namedFor(layout, kind, listing).map(inRepo)),
    files: byKind((kind) => broughtBy(at, kind, from)),
  };
}
