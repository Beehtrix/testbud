/**
 * Where Cursor finds MCP servers in a repository that is no plugin, as its
 * prototype adapter states it: a third harness through the same contract, with
 * nothing added to the core for it.
 *
 * Held to `cursor-agent mcp list` (2026.12.23-045d656) by hand on 2026-12-28,
 * these rows and 42 public repositories; CI does not install that program. NOT COVERED: a plugin's servers. The
 * command leaves them out, so without an account nothing here can check them.
 */
import { describe } from "vitest";

import { cursorPrototype } from "./cursor-prototype.test-support.js";
import {
  published,
  readsAsTabled,
  type McpRepository,
} from "./mcp-repositories.test-support.js";

const OWN = ".cursor/mcp.json";
const DOT = ".mcp.json";

const keyed = (mcpServers: unknown): string => JSON.stringify({ mcpServers });

const MCP_REPOSITORIES: Readonly<Record<string, McpRepository>> = {
  "its own file": {
    files: (s) => ({ [OWN]: keyed(s(OWN, "c")) }),
    project: { c: OWN },
  },
  "its own file beside a root .mcp.json": {
    files: (s) => ({
      [OWN]: keyed(s(OWN, "c", "db")),
      [DOT]: keyed(s(DOT, "d", "db")),
    }),
    project: { c: OWN, db: OWN },
  },
  "a root .mcp.json alone": {
    files: (s) => ({ [DOT]: keyed(s(DOT, "d")) }),
    project: {},
  },
  // A real repository, at the commit after the @.
  "vsync@033ca4e": {
    ...published("vsync@033ca4e"),
    project: {
      context7: OWN,
      // eslint-disable-next-line local/no-harness-names -- the name of a server in that repository.
      "codex-cli": OWN,
    },
  },
};

describe("which file each server is read from", () => {
  // Guards: a server Cursor never starts, called declared.
  readsAsTabled(cursorPrototype.layout, MCP_REPOSITORIES);
});
