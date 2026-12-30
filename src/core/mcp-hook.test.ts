/**
 * MCP-hook detector suite (vitest): complete action on a declared server passes, a command hook is ignored, missing tool → incomplete, undeclared server flagged (with a declared set), GATE (no declared set → quiet), built-in `ide` allowlisted, non-object/empty hooks → none
 */
import { test } from "vitest";
import assert from "node:assert/strict";

import { verifyMcpHookTargets } from "./mcp-hook.js";
import { claudeCodeDialect } from "../adapters/claude-code/dialect.js";
import { suite } from "../testing/harnesses.test-support.js";
import type { HarnessDialect } from "./dialect.js";

/** The issues of a project's hooks, where the project declares `servers`. */
const targetIssues = (
  written: unknown,
  servers: readonly string[],
  dialect: HarnessDialect,
) =>
  verifyMcpHookTargets(
    written,
    { declared: { project: servers }, by: "project" },
    dialect,
  );

const hooks = (action: Record<string, unknown>) => ({
  PreToolUse: [{ matcher: "Bash", hooks: [action] }],
});

test("a complete mcp_tool action on a declared server passes", () => {
  assert.deepEqual(
    targetIssues(
      hooks({ type: "mcp_tool", server: "github", tool: "search" }),
      ["github"],
      claudeCodeDialect,
    ),
    [],
  );
});

test("a command hook is ignored entirely", () => {
  assert.deepEqual(
    targetIssues(
      hooks({ type: "command", command: "echo hi" }),
      ["github"],
      claudeCodeDialect,
    ),
    [],
  );
});

test("an mcp_tool action missing tool is flagged incomplete (any declared set)", () => {
  const issues = targetIssues(
    hooks({ type: "mcp_tool", server: "github" }),
    [],
    claudeCodeDialect,
  );
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "incomplete");
  assert.match(issues[0].message, /missing a tool field/);
});

test("an undeclared server is flagged when the plugin declares a set", () => {
  const issues = targetIssues(
    hooks({ type: "mcp_tool", server: "linear", tool: "x" }),
    ["github"],
    claudeCodeDialect,
  );
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "undeclared-server");
  assert.equal(issues[0].server, "linear");
  // Guards: a hook called dead that runs for whoever has the server (#1649).
  assert.doesNotMatch(issues[0].message, /can't resolve|never/);
});

/** The names a plugin's hook on its own server `good` is told to use. */
const advisedIn = (
  dialect: HarnessDialect,
  written: string,
  enclosing: readonly string[] = [],
) =>
  verifyMcpHookTargets(
    hooks({ type: "mcp_tool", server: written, tool: "x" }),
    {
      declared: {
        project: [],
        plugin: { name: "planted", servers: ["good"], enclosing },
      },
      by: "plugin",
    },
    dialect,
  ).map((i) => [i.kind, i.message.split('Use "').at(1)?.replace('".', "")]);

suite("a plugin's hook on its own server", {
  "claude-code": ({ dialect }) => {
    test("runs by the name the session has, and is told it otherwise", () => {
      assert.deepEqual(advisedIn(dialect, "plugin:planted:good"), []);
      assert.deepEqual(advisedIn(dialect, "good"), [
        ["other-name", "plugin:planted:good"],
      ]);
    });
    test("reaches the server of that name of the project around it", () => {
      // Guards: a hook charged that runs in the project the plugin is kept in (#1648).
      assert.deepEqual(advisedIn(dialect, "good", ["good"]), []);
    });
  },
  codex: ({ dialect }) => {
    test("runs by the declared name", () => {
      assert.deepEqual(advisedIn(dialect, "good"), []);
    });
  },
});

test("GATE: with no declared set, a complete action isn't flagged for its server", () => {
  assert.deepEqual(
    targetIssues(
      hooks({ type: "mcp_tool", server: "linear", tool: "x" }),
      [],
      claudeCodeDialect,
    ),
    [],
  );
});

test("a built-in server (ide) is allowlisted even when undeclared", () => {
  assert.deepEqual(
    targetIssues(
      hooks({ type: "mcp_tool", server: "ide", tool: "getDiagnostics" }),
      ["github"],
      claudeCodeDialect,
    ),
    [],
  );
});

test("non-object / empty hooks → no issues", () => {
  assert.deepEqual(targetIssues(undefined, ["a"], claudeCodeDialect), []);
  assert.deepEqual(targetIssues({}, ["a"], claudeCodeDialect), []);
});
