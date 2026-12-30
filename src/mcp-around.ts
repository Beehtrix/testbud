/**
 * The declared MCP servers as a check of a hook's servers is told them: by the
 * session that starts each, and with the plugin's name, which a harness may put
 * into theirs.
 */
import type { FileView } from "./core/file-view.js";
import type { PluginLayout } from "./core/layout.js";
import type { DeclaredMcpNames } from "./core/mcp-run-names.js";
import { manifestNameIn } from "./hook-blocks.js";
import { upToRepository } from "./marketplace.js";
import { declaredMcpServers, type McpServerSources } from "./mcp-sources.js";

/** The project servers declared in the folders above the plugin's, up to the repository's root. */
const enclosingServers = (
  view: FileView,
  layout: PluginLayout,
): readonly string[] =>
  upToRepository(view, view.root)
    .slice(1)
    .flatMap(
      (root) => declaredMcpServers({ ...view, root }, layout).bySession.project,
    );

/**
 * A config file whose servers were not read may declare any, so then none are
 * passed on and the checks say nothing. A plugin with no name of its own has
 * servers whose names in a session are not known: they count as the project's,
 * by which nothing is said of them.
 */
export function declaredMcpNames(
  view: FileView,
  layout: PluginLayout,
  { bySession, unread }: McpServerSources,
): DeclaredMcpNames {
  if (unread.length > 0) return { project: [] };
  const { project, plugin: servers } = bySession;
  const name = manifestNameIn(view, layout);
  return name === null
    ? { project: [...project, ...servers] }
    : {
        project,
        plugin: { name, servers, enclosing: enclosingServers(view, layout) },
      };
}
