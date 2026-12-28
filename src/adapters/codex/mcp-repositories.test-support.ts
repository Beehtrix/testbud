/** Where Codex starts MCP servers from, repository by repository (0.153.0, 0.180.0). */
import type { McpRepository } from "../../testing/mcp-repositories.test-support.js";
import { tomlSettingsCodec } from "../../core/settings-codec.js";

const MANIFEST = ".codex-plugin/plugin.json";
const SETTINGS = ".codex/config.toml";
const DOT = ".mcp.json";
const NAMED = "servers.json";

const text = (value: unknown): string => JSON.stringify(value);
const manifest = (mcpServers?: unknown) => ({
  [MANIFEST]: text({
    name: "p",
    version: "1.0.0",
    description: "A plugin.",
    mcpServers,
  }),
});
const keyed = (mcpServers: unknown): string => text({ mcpServers });
const toml = (mcp_servers: Readonly<Record<string, object>>): string =>
  tomlSettingsCodec.render({ mcp_servers });

export const MCP_REPOSITORIES: Readonly<Record<string, McpRepository>> = {
  "no plugin": {
    files: (s) => ({
      [SETTINGS]: toml(s(SETTINGS, "c", "db")),
      [DOT]: keyed(s(DOT, "d", "db")),
    }),
    project: { c: SETTINGS, db: SETTINGS },
    notLoaded: [DOT],
  },
  "no plugin, .mcp.json alone": {
    files: (s) => ({ [DOT]: keyed(s(DOT, "d")) }),
    project: {},
    notLoaded: [DOT],
  },
  "a plugin": {
    files: (s) => ({
      ...manifest(),
      [SETTINGS]: toml(s(SETTINGS, "c", "db")),
      [DOT]: keyed(s(DOT, "d", "db")),
    }),
    project: { c: SETTINGS, db: SETTINGS },
    plugin: { d: DOT, db: DOT },
  },
  "a plugin, servers without the key": {
    files: (s) => ({ ...manifest(), [DOT]: text(s(DOT, "d")) }),
    project: {},
    plugin: { d: DOT },
  },
  "a plugin whose file starts with a byte-order mark": {
    files: (s) => ({ ...manifest(), [DOT]: `\uFEFF${keyed(s(DOT, "d"))}` }),
    project: {},
    plugin: {},
    unread: [DOT],
  },
  "a plugin whose manifest holds servers": {
    files: (s) => ({
      ...manifest(s(MANIFEST, "m")),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: {},
    plugin: { m: MANIFEST },
  },
  "a plugin whose manifest names a file": {
    files: (s) => ({
      ...manifest(`./${NAMED}`),
      [NAMED]: keyed(s(NAMED, "o")),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: {},
    plugin: { o: NAMED },
  },
  "a plugin whose manifest names a file that is not there": {
    files: (s) => ({
      ...manifest("./gone.json"),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: {},
    plugin: {},
    // A build may write it: no server is called undeclared.
    unread: ["gone.json"],
  },
  "a plugin whose manifest names a path without ./": {
    files: (s) => ({
      ...manifest(NAMED),
      [NAMED]: keyed(s(NAMED, "o")),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: {},
    plugin: { d: DOT },
  },
};
