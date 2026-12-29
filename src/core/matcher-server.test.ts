/** A matcher on a plugin's own MCP server, and the matcher it is told to be. */
import { test } from "vitest";
import assert from "node:assert/strict";

import { suite } from "../testing/harnesses.test-support.js";
import type { HarnessDialect } from "./dialect.js";
import { mcpServerFinding } from "./matcher-server.js";
import { spellingOf } from "./mcp-matcher.js";
import { mcpServersInToolNames } from "./mcp-run-names.js";

/** What is said of one matcher of the plugin `planted`, which declares `servers`. */
const onPlugin =
  (dialect: HarnessDialect, servers: readonly string[]) =>
  (matcher: string) => {
    const declared = { project: [], plugin: { name: "planted", servers } };
    const names = mcpServersInToolNames(declared, dialect);
    const around = { declared, by: "plugin" } as const;
    const spelling = spellingOf(dialect, names) ?? assert.fail("no prefix");
    return mcpServerFinding(matcher, spelling, {
      dialect,
      around,
    });
  };
function expectOtherName(
  found: ReturnType<typeof mcpServerFinding>,
  suggestion: string,
): void {
  // Guards: the prefix, or the rest of the matcher, damaged by the edit.
  assert.equal(found?.kind, "mcp-other-name");
  assert.equal(found.suggestion, suggestion);
}

suite("a matcher on a plugin's own server is held to the name its tools have", {
  "claude-code": ({ dialect }) => {
    test("the declared name is advised out, the whole matcher kept", () => {
      const found = onPlugin(dialect, ["mc", "$&"]);
      expectOtherName(found("mcp__mc__.*"), "mcp__plugin_planted_mc__.*");
      expectOtherName(found("mcp__mc__ping"), "mcp__plugin_planted_mc__ping");
      assert.equal(found("mcp__plugin_planted_mc__.*"), null);
    });
  },
  codex: ({ dialect }) => {
    test("a server keeps its name, less what a tool's name cannot hold", () => {
      const found = onPlugin(dialect, ["mc", "my-dash"]);
      assert.equal(found("mcp__mc__.*"), null);
      assert.equal(found("mcp__my_dash__.*"), null);
      expectOtherName(found("mcp__my-dash__.*"), "mcp__my_dash__.*");
    });
  },
});

suite("a dialect that does not say what its servers are called", {
  "claude-code": ({ dialect }) => {
    // Guards: a user told anything of a name nobody measured.
    test("no server is judged", () => {
      const silent = { ...dialect, experimental_mcpRunNames: undefined };
      const found = onPlugin(silent, ["good"]);
      assert.equal(found("mcp__good__.*"), null);
      assert.equal(found("mcp__ghost__.*"), null);
    });
  },
  codex: ({ dialect }) => {
    test("no server is judged", () => {
      const silent = { ...dialect, experimental_mcpRunNames: undefined };
      assert.equal(onPlugin(silent, ["my-dash"])("mcp__my-dash__.*"), null);
    });
  },
});
