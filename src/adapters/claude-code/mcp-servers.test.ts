/** Which files testbud reads Claude Code's MCP servers from. */
import { describe } from "vitest";

import { readsAsTabled } from "../../testing/mcp-repositories.test-support.js";
import { claudeCodeLayout } from "./layout.js";
import { MCP_REPOSITORIES } from "./mcp-repositories.test-support.js";

describe("the MCP servers of a repository", () => {
  readsAsTabled(claudeCodeLayout, MCP_REPOSITORIES);
});
