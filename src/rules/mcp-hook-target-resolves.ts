/**
 * `mcp-hook-target-resolves` — a `type: "mcp_tool"` hook with no server or no
 * tool, or aimed at a server the plugin does not declare: it never dispatches.
 * See docs/rules/mcp-hook-target-resolves.md.
 */
import { defineRule, type Finding, type ScanInput } from "../core/rule.js";

const findings = (scan: ScanInput): readonly Finding<"mcp-hook">[] =>
  scan.mcpHookIssues.map((i) => ({
    kind: "finding",
    path: i.configFile,
    subject: i.server ?? "mcp_tool hook",
    message: i.message,
    price: "mcp-hook",
    harnesses: i.harnesses,
  }));

export const mcpHookTargetResolves = defineRule({
  id: "mcp-hook-target-resolves",
  group: "structural",
  bucket: "external-decidable",
  surface: ["hook", "mcp"],
  defaultSeverity: "warn",
  cure: "edit",
  summary: "A type:mcp_tool hook action is complete + names a declared server.",
  detector: "verifyMcpHookTargets",
  prices: ["mcp-hook"],
  findings,
});
