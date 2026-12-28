/**
 * The grade `testbud audit` gives a repository by its MCP servers alone, through
 * the built command: none where Claude Code starts no server.
 */
import { describe } from "vitest";

import { gradedAsTabled } from "../../testing/mcp-repositories.test-support.js";
import { claudeCodeAdapter } from "./adapter.js";
import { MCP_REPOSITORIES } from "./mcp-repositories.test-support.js";

describe("the grade of a repository with MCP servers alone", () => {
  gradedAsTabled(claudeCodeAdapter.name, MCP_REPOSITORIES);
});
