/**
 * Which files give Claude Code its MCP servers, in each session (2.1.358, held
 * by `./mcp-loading.real-agent.test.ts`). In the repository: `.mcp.json` alone. In
 * the installed plugin: `.mcp.json` too, and what the manifest's `mcpServers`
 * holds: the servers, a path of a file with them, or a list of both, the last
 * of the list winning a name, and all of them winning over `.mcp.json`.
 *
 * 🔴 NO `remeda` AND NO SCHEMA LIBRARY HERE: a compiled hook loads the layout
 * this is part of.
 */
import { posix } from "node:path";

import type { LoadInput, McpConfig } from "../../entries/harness/kit.js";
import { isRecord, recordAt, staysInside } from "./skill-paths.js";

const KEY = "mcpServers";

const json = (text: string): unknown => JSON.parse(text);

const isLaunched = (server: unknown): boolean =>
  isRecord(server) && ("command" in server || "url" in server);

/** The servers of a file a plugin has: under the key, or bare at the top. */
function serversAt(input: LoadInput, file: string): unknown {
  const held = recordAt(input, file, json);
  if (KEY in held) return held[KEY];
  return Object.values(held).some(isLaunched) ? held : undefined;
}

/** What one item of the manifest's `mcpServers` gives. */
function itemOf(
  input: LoadInput,
  { file, servers: item }: McpConfig,
): readonly McpConfig[] {
  // Without `./` the plugin does not load at all: not followed, so unknown.
  if (typeof item !== "string" || !item.startsWith("./"))
    return [{ file, servers: item }];
  const named = posix.normalize(item);
  // Claude Code leaves a path out of the plugin and loads the rest.
  if (!staysInside(named)) return [];
  // Not there, or broken: a build may still write it, so what it holds is unknown.
  const servers = serversAt(input, named);
  return [
    servers === undefined ? { file, servers: item } : { file: named, servers },
  ];
}

/** Every file the manifest's `mcpServers` stands for, strongest first. */
function fromManifest(
  input: LoadInput,
  { file, servers }: McpConfig,
): readonly McpConfig[] {
  const items: readonly unknown[] = Array.isArray(servers)
    ? servers
    : [servers];
  // The last of the list wins a name, so it goes first.
  return items.reduceRight<readonly McpConfig[]>(
    (got, item) => [...got, ...itemOf(input, { file, servers: item })],
    [],
  );
}

/** The files of the layout's list that are no manifest: `.mcp.json`. */
const ownFiles = ({ layout }: LoadInput): readonly string[] =>
  layout.mcpFiles
    .map((f) => f.path)
    .filter((path) => layout.manifests.every((m) => m.path !== path));

/** The servers an installed plugin starts, strongest first. */
export function pluginMcp(input: LoadInput): readonly McpConfig[] {
  const { project, plugin = project } = input.listed;
  const isManifest = ({ file }: McpConfig): boolean =>
    !ownFiles(input).includes(file);
  const listed = plugin.mcp.filter((c) => !isManifest(c));
  const bare = ownFiles(input)
    .filter((file) => listed.every((c) => c.file !== file))
    .map((file) => ({ file, servers: serversAt(input, file) }))
    .filter(({ servers }) => servers !== undefined);
  return [
    ...plugin.mcp.filter(isManifest).flatMap((c) => fromManifest(input, c)),
    ...listed,
    ...bare,
  ];
}
