/** Where Codex starts MCP servers from, repository by repository (0.153.0, 0.180.0). */
import {
  published,
  type McpRepository,
} from "../../testing/mcp-repositories.test-support.js";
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
    unread: { [DOT]: "unparsable" },
  },
  "a plugin whose file is cut short": {
    files: () => ({ ...manifest(), [DOT]: '{ "mcpServers": {' }),
    project: {},
    plugin: {},
    unread: { [DOT]: "unparsable" },
  },
  "a plugin whose manifest names a file cut short": {
    files: (s) => ({
      ...manifest(`./${NAMED}`),
      [NAMED]: '{ "mcpServers": {',
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: {},
    plugin: {},
    unread: { [NAMED]: "unparsable" },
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
    unread: { "gone.json": "not-modelled" },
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
  // Real repositories, at the commit after the @.
  "ida-pro-mcp@127f4da": {
    ...published("ida-pro-mcp@127f4da"),
    project: {},
    plugin: { idalib: ".codex-plugin/mcp.json" },
  },
  "kraken-cli@981418e": {
    ...published("kraken-cli@981418e"),
    project: {},
    plugin: { kraken: MANIFEST },
  },
  "deja-vu@b6f4ff5": {
    ...published("deja-vu@b6f4ff5"),
    project: {},
    plugin: { deja: "codex-plugin/.mcp.json" },
  },
  "vsync@033ca4e": {
    ...published("vsync@033ca4e"),
    project: { context7: SETTINGS, "codex-cli": SETTINGS },
    notLoaded: [DOT],
  },
  "shopmon@b10e93c": {
    ...published("shopmon@b10e93c"),
    project: {},
    notLoaded: [DOT],
  },
};
