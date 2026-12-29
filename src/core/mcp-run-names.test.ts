/** What a hook's name for an MCP server comes to, for harnesses that name them differently. */
import { describe, expect, it } from "vitest";

import {
  mcpRunNameProblems,
  mcpServersInToolNames,
  mcpServerVerdict,
  type DeclaredMcpNames,
  type McpRunNames,
  type McpRunNamesDialect,
  type McpServerMention,
} from "./mcp-run-names.js";

const plugin = { name: "planted", servers: ["good", "my-dash"] };
const own: DeclaredMcpNames = { project: [], plugin };
const kept: DeclaredMcpNames = {
  project: [],
  plugin: { ...plugin, enclosing: ["good", "my.srv"] },
};
const dotted: DeclaredMcpNames = {
  project: [],
  plugin: { name: "planted", servers: ["my.srv"] },
};
const never = (runName: string) => ({
  kind: "never-runs",
  runName,
  capturedFrom: "made up",
});
const runs = { kind: "runs" };
const undeclared = { kind: "undeclared" };

type Row = readonly [
  mention: McpServerMention,
  declared: DeclaredMcpNames,
  verdict: object,
];

const server = (
  written: string,
  by: McpServerMention["by"] = "plugin",
): McpServerMention => ({ written, by, as: "server" });
const inTool = (
  written: string,
  by: McpServerMention["by"] = "plugin",
): McpServerMention => ({ written, by, as: "tool-name" });

const holds = (dialect: McpRunNamesDialect, rows: readonly Row[]): void => {
  it.each(rows)("%o", (mention, declared, verdict) => {
    expect(mcpServerVerdict(mention, declared, dialect)).toEqual(verdict);
  });
};

/** A harness that names a plugin's server after the plugin. */
const LONG: McpRunNamesDialect = {
  knownMcpServers: ["built-in"],
  experimental_mcpRunNames: {
    pluginServer: (q) => `${q.plugin}:${q.server}`,
    inToolName: (name) => name.replaceAll(/[^A-Za-z0-9_-]/g, "_"),
    capturedFrom: "made up",
  },
};

describe("where a plugin's server is named after the plugin", () => {
  holds(LONG, [
    [server("good"), own, never("planted:good")],
    [server("planted:good"), own, runs],
    [inTool("good"), own, never("planted_good")],
    [inTool("planted_good"), own, runs],
    [server("good", "project"), own, never("planted:good")],
    [server("planted:good", "project"), own, runs],
    // Another plugin's, or the user's own: nobody here can tell.
    [server("fx"), own, undeclared],
    [server("other:ox"), own, undeclared],
    [inTool("other_ox"), own, undeclared],
    [server("good", "project"), { project: ["good"] }, runs],
    [inTool("my_srv", "project"), { project: ["my.srv"] }, runs],
    // A matcher pins the tool's spelling of a name, and it is still that server.
    [inTool("my_srv"), dotted, never("planted_my_srv")],
    [inTool("my.srv"), dotted, never("planted_my_srv")],
    [server("my_srv"), dotted, undeclared],
    [inTool("fx", "project"), { project: ["good"] }, undeclared],
    [inTool("built-in", "project"), { project: ["good"] }, runs],
    // Guards: a plugin's dead hook excused by a project server of that name.
    [server("good"), { project: ["good"], plugin }, never("planted:good")],
    [server("good", "project"), { project: ["good"], plugin }, runs],
    // The project the plugin is kept in has its own `good`, and a `my.srv`.
    [server("good"), kept, runs],
    [inTool("my_srv"), kept, runs],
    [server("my-dash"), kept, never("planted:my-dash")],
    [server("good", "project"), kept, never("planted:good")],
  ]);
});

describe("where a plugin's server keeps its name and a tool's name holds no `-`", () => {
  const dialect: McpRunNamesDialect = {
    experimental_mcpRunNames: {
      pluginServer: (q) => q.server,
      inToolName: (name) => name.replaceAll("-", "_"),
      capturedFrom: "made up",
    },
  };
  holds(dialect, [
    [server("good"), own, runs],
    [inTool("good"), own, runs],
    [server("planted:good"), own, undeclared],
    [inTool("my-dash"), own, never("my_dash")],
    [inTool("my_dash"), own, runs],
    [server("my-dash"), own, runs],
    [server("fx", "project"), own, undeclared],
  ]);
});

describe("a dialect that says nothing", () => {
  const unknown = { kind: "unknown" };
  // Guards: a user charged, or told anything, for what nobody measured.
  holds({ knownMcpServers: ["built-in"] }, [
    [server("good"), own, unknown],
    [inTool("good"), own, unknown],
    [inTool("fx"), own, unknown],
    [server("built-in"), own, runs],
  ]);
});

describe("mcpRunNameProblems", () => {
  const names: McpRunNames = {
    pluginServer: (q) => q.server,
    inToolName: (name) => name,
    capturedFrom: "a probe",
  };
  it("finds nothing wrong with names that tell servers apart, or with none", () => {
    expect(mcpRunNameProblems(names)).toEqual([]);
    expect(mcpRunNameProblems(undefined)).toEqual([]);
  });
  it("refuses one name for two servers, and names from nowhere", () => {
    expect(
      mcpRunNameProblems({
        ...names,
        pluginServer: (q) => q.plugin,
        capturedFrom: " ",
      }),
    ).toHaveLength(2);
  });
});

describe("mcpServersInToolNames", () => {
  const declared: DeclaredMcpNames = { project: ["my.srv"], plugin };
  it("gives the run-time names, then the declared ones, each once", () => {
    const names: McpRunNames = {
      pluginServer: (q) => `${q.plugin}:${q.server}`,
      inToolName: (name) => name.replaceAll(/[.:]/g, "_"),
      capturedFrom: "made up",
    };
    // Guards: a reader of tool names that takes a plugin's server for another's.
    expect(
      mcpServersInToolNames(declared, { experimental_mcpRunNames: names }),
    ).toEqual([
      "my_srv",
      "planted_good",
      "planted_my-dash",
      "my.srv",
      "good",
      "my-dash",
    ]);
  });
  it("gives a declared name as a tool's name spells it, too", () => {
    expect(mcpServersInToolNames(dotted, LONG)).toEqual([
      "planted_my_srv",
      "my.srv",
      "my_srv",
    ]);
  });
  it("gives the declared names where the dialect says nothing", () => {
    expect(mcpServersInToolNames(declared, {})).toEqual([
      "my.srv",
      "good",
      "my-dash",
    ]);
  });
});
