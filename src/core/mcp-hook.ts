/**
 * MCP-hook target verification — the cross-referencing moat applied to a
 * `type: "mcp_tool"` HOOK action. Claude Code hooks support five action types
 * (command / http / mcp_tool / prompt / agent); an `mcp_tool` action calls a tool
 * on an already-connected MCP server and REQUIRES a `server` + `tool` field. Two
 * ways it silently never fires:
 *
 *   1. it omits `server` or `tool` — malformed, can't dispatch (unambiguous, like
 *      mcp-config; always flagged);
 *   2. it calls a declared server by a name that server does not run under: a
 *      harness may start a plugin's `good` under a longer one
 *      (`./mcp-run-names.ts`).
 *
 * A server declared nowhere here is said and is no defect: the user may have it,
 * or another plugin. It is said only where the repository declares some servers,
 * and never of a built-in one such as `ide`. Where the dialect does not say how
 * its harness names servers, no name is judged.
 *
 * Pure + high-precision. ONE detector reused by scan + the
 * `mcp-hook-target-resolves` lint rule. The dialect is injected (core ⊄ adapter).
 *
 * Scope note: a matcher that names a server (`mcp__server__.*`) is a different,
 * regex-shaped check (`./hook-matcher.ts`); this one is the literal `mcp_tool`
 * action target only.
 */
import type { HarnessDialect } from "./dialect.js";
import {
  declaresNone,
  mcpServerVerdict,
  type McpServersAround,
} from "./mcp-run-names.js";

export type McpHookIssueKind =
  | "incomplete"
  /** A declared server, by a name it does not run under. */
  | "other-name"
  /** The hook runs only for people who have the server. */
  | "undeclared-server";

export interface McpHookIssue {
  readonly server: string | null;
  readonly kind: McpHookIssueKind;
  readonly message: string;
}

/**
 * Collect the action objects from a hooks config. The canonical Claude Code shape
 * is `{ <event>: [ { matcher?, hooks: [ <action>, … ] }, … ] }`; we also tolerate
 * an entry that IS an action (a `type` field directly). Non-object input → none.
 */
function collectHookActions(hooks: unknown): Record<string, unknown>[] {
  const actions: Record<string, unknown>[] = [];
  if (hooks === null || typeof hooks !== "object") return actions;
  for (const groups of Object.values(hooks as Record<string, unknown>)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      if (group === null || typeof group !== "object") continue;
      const g = group as Record<string, unknown>;
      if (Array.isArray(g.hooks)) {
        for (const a of g.hooks)
          if (a !== null && typeof a === "object")
            actions.push(a as Record<string, unknown>);
      } else if (typeof g.type === "string") {
        actions.push(g);
      }
    }
  }
  return actions;
}

/** What there is to say of the server a complete action names, or null. */
function serverIssue(
  server: string,
  { declared, by }: McpServersAround,
  dialect: HarnessDialect,
): McpHookIssue | null {
  if (declaresNone(declared)) return null;
  const mention = { written: server, as: "server", by } as const;
  const verdict = mcpServerVerdict(mention, declared, dialect);
  switch (verdict.kind) {
    case "runs":
    case "unknown":
      return null;
    case "never-runs":
      return {
        server,
        kind: "other-name",
        message: `mcp_tool hook calls server "${server}", but the one declared here runs as "${verdict.runName}". Use "${verdict.runName}".`,
      };
    case "undeclared":
      return {
        server,
        kind: "undeclared-server",
        message: `mcp_tool hook calls server "${server}", which is not declared here: the hook runs only for people who have that server.`,
      };
  }
}

/**
 * Verify every `type: "mcp_tool"` hook action of one file against the declared
 * MCP servers. Returns an {@link McpHookIssue} for each incomplete action (no
 * `server`/`tool`) and, when some servers are declared, for each action whose
 * `server` is not the name of a declared or a built-in one.
 */
export function verifyMcpHookTargets(
  hooks: unknown,
  around: McpServersAround,
  dialect: HarnessDialect,
): McpHookIssue[] {
  const issues: McpHookIssue[] = [];
  for (const action of collectHookActions(hooks)) {
    if (action.type !== "mcp_tool") continue;
    const server = typeof action.server === "string" ? action.server : "";
    const tool = typeof action.tool === "string" ? action.tool : "";
    if (server === "" || tool === "") {
      issues.push({
        server: server || null,
        kind: "incomplete",
        message: `mcp_tool hook is missing a ${server === "" ? "server" : "tool"} field — it can't dispatch.`,
      });
      continue;
    }
    const issue = serverIssue(server, around, dialect);
    if (issue !== null) issues.push(issue);
  }
  return issues;
}
