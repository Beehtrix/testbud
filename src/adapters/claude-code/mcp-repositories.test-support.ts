/** Where Claude Code starts MCP servers from, repository by repository (2.1.358). */
import {
  published,
  type McpRepository,
} from "../../testing/mcp-repositories.test-support.js";

const MANIFEST = ".claude-plugin/plugin.json";
const DOT = ".mcp.json";
const NAMED = "servers.json";

const text = (value: unknown): string => JSON.stringify(value);
const manifest = (mcpServers?: unknown) => ({
  [MANIFEST]: text({ name: "p", version: "1.0.0", mcpServers }),
});
const keyed = (mcpServers: unknown): string => text({ mcpServers });

export const MCP_REPOSITORIES: Readonly<Record<string, McpRepository>> = {
  "no plugin": {
    files: (s) => ({ [DOT]: keyed(s(DOT, "d", "db")) }),
    project: { d: DOT, db: DOT },
  },
  "no plugin, servers without the key": {
    files: (s) => ({ [DOT]: text(s(DOT, "d")) }),
    project: {},
  },
  "a plugin": {
    files: (s) => ({ ...manifest(), [DOT]: keyed(s(DOT, "d")) }),
    project: { d: DOT },
    plugin: { d: DOT },
  },
  "a plugin, servers without the key": {
    files: (s) => ({ ...manifest(), [DOT]: text(s(DOT, "d")) }),
    project: {},
    plugin: { d: DOT },
  },
  "a plugin whose manifest holds servers": {
    files: (s) => ({
      ...manifest(s(MANIFEST, "m", "db")),
      [DOT]: keyed(s(DOT, "d", "db")),
    }),
    project: { d: DOT, db: DOT },
    plugin: { m: MANIFEST, db: MANIFEST, d: DOT },
  },
  "a plugin whose manifest names a file": {
    files: (s) => ({
      ...manifest(`./${NAMED}`),
      [NAMED]: keyed(s(NAMED, "o", "db")),
      [DOT]: keyed(s(DOT, "d", "db")),
    }),
    project: { d: DOT, db: DOT },
    plugin: { o: NAMED, db: NAMED, d: DOT },
  },
  "a plugin whose manifest names a file without the key": {
    files: (s) => ({
      ...manifest(`./${NAMED}`),
      [NAMED]: text(s(NAMED, "o")),
    }),
    project: {},
    plugin: { o: NAMED },
  },
  "a plugin whose manifest lists a file, then servers": {
    files: (s) => ({
      ...manifest([`./${NAMED}`, s(MANIFEST, "m", "db")]),
      [NAMED]: keyed(s(NAMED, "o", "db")),
    }),
    project: {},
    plugin: { m: MANIFEST, db: MANIFEST, o: NAMED },
  },
  "a plugin whose manifest lists servers, then a file": {
    files: (s) => ({
      ...manifest([s(MANIFEST, "m", "db"), `./${NAMED}`]),
      [NAMED]: keyed(s(NAMED, "o", "db")),
    }),
    project: {},
    plugin: { m: MANIFEST, db: NAMED, o: NAMED },
  },
  "a plugin whose manifest names a file that is not there": {
    files: (s) => ({
      ...manifest("./gone.json"),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: { d: DOT },
    plugin: { d: DOT },
    // A build may write it: no server is called undeclared.
    unread: { [MANIFEST]: "not-modelled" },
  },
  "a plugin whose manifest names a file outside it": {
    files: (s) => ({
      ...manifest("./../servers.json"),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: { d: DOT },
    plugin: { d: DOT },
  },
  "a plugin whose manifest names a file that starts with two dots": {
    files: (s) => ({
      ...manifest("./..servers.json"),
      "..servers.json": keyed(s("..servers.json", "o")),
    }),
    project: {},
    plugin: { o: "..servers.json" },
  },
  "a plugin by its marketplace alone": {
    files: (s) => ({
      ".claude-plugin/marketplace.json": text({
        name: "m",
        owner: { name: "o" },
        plugins: [{ name: "p", source: "./" }],
      }),
      [DOT]: keyed(s(DOT, "d")),
    }),
    project: { d: DOT },
    plugin: { d: DOT },
  },
  // Real repositories, at the commit after the @.
  "octagon-mcp-server@4b0db52": {
    ...published("octagon-mcp-server@4b0db52"),
    project: {},
    plugin: { "octagon-mcp": ".claude-plugin/mcp.json" },
  },
  "ida-pro-mcp@127f4da": {
    ...published("ida-pro-mcp@127f4da"),
    project: {},
    plugin: { idalib: MANIFEST },
  },
  "gds-agent@bef2f3b": {
    ...published("gds-agent@bef2f3b"),
    project: {},
    plugin: { "neo4j-gds": "mcp.json" },
  },
  "kraken-cli@981418e": {
    ...published("kraken-cli@981418e"),
    project: { kraken: DOT },
    plugin: { kraken: MANIFEST },
  },
  "vsync@033ca4e": {
    ...published("vsync@033ca4e"),
    project: {
      context7: DOT,
      // eslint-disable-next-line local/no-harness-names -- the name of a server in that repository.
      "codex-cli": DOT,
    },
  },
  "shopmon@b10e93c": {
    ...published("shopmon@b10e93c"),
    project: { shadcn: DOT, "agent-browser": DOT },
  },
};
