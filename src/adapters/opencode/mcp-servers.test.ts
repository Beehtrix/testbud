/**
 * Which of its four config files OpenCode takes each MCP server from.
 *
 * Held to `opencode debug config` (1.19.6) by hand on 2026-12-28, these rows
 * and 42 public repositories; CI does not install that program.
 */
import { describe } from "vitest";

import {
  published,
  readsAsTabled,
  type McpRepository,
} from "../../testing/mcp-repositories.test-support.js";
import { opencodeLayout } from "./layout.js";

const ROOT = "opencode.json";
const INNER = ".opencode/opencode.jsonc";
const DOT = ".mcp.json";

const own = (mcp: unknown): string => JSON.stringify({ mcp });

const MCP_REPOSITORIES: Readonly<Record<string, McpRepository>> = {
  "two config files": {
    files: (s) => ({
      [ROOT]: own(s(ROOT, "r", "db")),
      [INNER]: `// ours\n${own(s(INNER, "i", "db"))}`,
    }),
    project: { r: ROOT, i: INNER, db: INNER },
  },
  "a root .mcp.json alone": {
    files: (s) => ({ [DOT]: JSON.stringify({ mcpServers: s(DOT, "d") }) }),
    project: {},
  },
  // A real repository, at the commit after the @.
  "vsync@033ca4e": {
    ...published("vsync@033ca4e"),
    project: {
      context7: ROOT,
      // eslint-disable-next-line local/no-harness-names -- the name of a server in that repository.
      "codex-cli": ROOT,
    },
  },
};

describe("which file each server is read from", () => {
  // Guards: a server OpenCode never starts, called declared.
  readsAsTabled(opencodeLayout, MCP_REPOSITORIES);
});
