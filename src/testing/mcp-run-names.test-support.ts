/**
 * Which hooks reach an MCP server, by the name they call it: one probe for
 * every harness. Each server and each matcher hook writes a line when it runs,
 * so a hook that never runs is one with no line. Every run holds hooks that do
 * run, so an empty log is a broken probe and not an answer.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { partition, unique } from "remeda";
import { expect } from "vitest";

import type { HarnessDialect } from "../core/dialect.js";
import {
  mcpServerVerdict,
  type DeclaredMcpNames,
  type McpServerMention,
} from "../core/mcp-run-names.js";
import { layDown } from "./mcp-repositories.test-support.js";

/** A server with one tool, `ping`, which writes down whose hook called it. */
const SERVER = `
const say = (id, result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
const [log, who] = process.argv.slice(2);
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === "initialize")
    return say(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: who, version: "1" } });
  if (method === "tools/list")
    return say(id, { tools: [{ name: "ping", description: "Answers.", inputSchema: { type: "object", properties: { from: { type: "string" } } } }] });
  if (method !== "tools/call") return say(id, {});
  const from = params.arguments?.from;
  if (from) require("node:fs").appendFileSync(log, "server " + from + " -> " + who + "\\n");
  say(id, { content: [{ type: "text", text: "pong" }] });
});
`;

const LOG = "log";
const SCRIPT = "server.cjs";

/** The folder one probe writes in, and what it put there. */
export function mcpProbe(at: string) {
  layDown(at, { [LOG]: "", [SCRIPT]: SERVER });
  const log = join(at, LOG);
  return {
    /**
     * The config of the server `name`; `who` is what the log calls it. The name
     * is an argument too: a session starts one of two servers whose configs are
     * the same.
     */
    server: (who: string, name: string) => ({
      command: process.execPath,
      args: [join(at, SCRIPT), log, who, name],
    }),
    /** An `mcp_tool` hook on the server called `name`. */
    onServer: (name: string) => ({
      type: "mcp_tool",
      server: name,
      tool: "ping",
      input: { from: name },
    }),
    /** A hook that writes its own matcher down. */
    onTools: (matcher: string) => ({
      matcher,
      hooks: [
        { type: "command", command: `echo 'matcher ${matcher}' >> '${log}'` },
      ],
    }),
    /** What ran, each once: `server <name> -> <who>` and `matcher <matcher>`. */
    ran: (): readonly string[] =>
      unique(
        readFileSync(log, "utf8")
          .split("\n")
          .filter((line) => line !== ""),
      ).sort((a, b) => a.localeCompare(b)),
  };
}

export type McpProbe = ReturnType<typeof mcpProbe>;

/** One repository: whose hooks they are, what it declares, and what runs. */
export interface RunNamesCase {
  readonly by: McpServerMention["by"];
  readonly declared: DeclaredMcpNames;
  /** Each name an `mcp_tool` hook is written with, and the server it reaches. */
  readonly servers: Readonly<Record<string, string | null>>;
  /** The same for the server in a matcher; true when the hook runs. */
  readonly inMatcher: Readonly<Record<string, boolean>>;
}

/** Holds one case to what the program did, and testbud's verdicts to both. */
export function expectRunNames(
  ran: readonly string[],
  dialect: HarnessDialect,
  { by, declared, servers, inMatcher }: RunNamesCase,
): void {
  const [onMatcher, onServer] = partition(ran, (l) => l.startsWith("matcher "));
  expect(onServer).toEqual(
    Object.entries(servers)
      .flatMap(([name, who]) =>
        who === null ? [] : [`server ${name} -> ${who}`],
      )
      .sort((a, b) => a.localeCompare(b)),
  );
  expect(onMatcher).toEqual(
    Object.entries(inMatcher)
      .flatMap(([name, runs]) =>
        runs ? [`matcher ${toolsOf(dialect, name)}`] : [],
      )
      .sort((a, b) => a.localeCompare(b)),
  );
  // Guards: a name said to run that never does, or charged and it runs.
  const mentions = [
    ...Object.entries(servers).map(
      ([written, who]) =>
        ({ written, as: "server", runs: who !== null }) as const,
    ),
    ...Object.entries(inMatcher).map(
      ([written, runs]) => ({ written, as: "tool-name", runs }) as const,
    ),
  ];
  mentions.forEach(({ written, as, runs }) => {
    const verdict = mcpServerVerdict({ written, as, by }, declared, dialect);
    if (verdict.kind !== "undeclared")
      expect({ written, as, says: verdict.kind }).toEqual({
        written,
        as,
        says: runs ? "runs" : "never-runs",
      });
  });
}

/** The matcher for every tool of the server written `name`. */
export const toolsOf = (dialect: HarnessDialect, name: string): string =>
  dialect.mcpTool.name({ server: name, tool: ".*", place: "model" });
