/**
 * `hook-matcher` — a hook `matcher` that does not fire as written: a tool-name
 * typo, a pattern that does not compile, an MCP pattern that reaches no tool or
 * misses real server names, or a server the plugin does not declare. See
 * docs/rules/hook-matcher.md.
 */
import { defineRule, type Finding, type ScanInput } from "../core/rule.js";

type Matcher = ScanInput["hookMatcherFindings"][number];
type Brief = NonNullable<Finding["brief"]>;

/** `use "X"` when the finding names a fix. */
const useSuggested = (f: Matcher): string | null =>
  f.suggestion === undefined ? null : `use "${f.suggestion}"`;

/** `A hook never fires: matcher "X" <why>`. */
const dead = (f: Matcher, why: string): string =>
  `A hook never fires: matcher "${f.matcher}" ${why}`;

/** Each kind in a few words; null where only the message names the cure. */
const SAYS: {
  readonly [K in Matcher["kind"]]: (f: Matcher) => Brief | null;
} = {
  "tool-typo": (f) => ({
    problem: dead(f, "matches no tool"),
    edit: useSuggested(f),
  }),
  "invalid-regex": (f) => ({
    problem: dead(f, "is not a valid pattern"),
    edit: null,
  }),
  "permission-syntax": (f) => ({
    problem: `A hook matcher is a permission rule: "${f.matcher}" selects no such call`,
    edit: useSuggested(f),
  }),
  "no-tool-name": (f) => ({
    problem: `A hook matcher, or a part of it, can match no tool: "${f.matcher}"`,
    edit: useSuggested(f),
  }),
  // With no server to suggest, its message spells the agent's own form out.
  "mcp-form": (f) =>
    f.suggestion === undefined
      ? null
      : { problem: dead(f, "matches no MCP tool"), edit: useSuggested(f) },
  "mcp-narrow": (f) => ({
    problem: `A hook skips some MCP tools: matcher "${f.matcher}" is too narrow`,
    edit: useSuggested(f),
  }),
  "mcp-undeclared": (f) => ({
    problem: dead(f, "names an MCP server the plugin does not declare"),
    edit: null,
  }),
  // Its message names the event the hook belongs on: nothing shorter says that.
  "not-a-source": () => null,
};

const findings = (scan: ScanInput): readonly Finding<"dead-matcher">[] =>
  scan.hookMatcherFindings.map((f) => {
    const brief = SAYS[f.kind](f);
    return {
      kind: "finding",
      path: f.at.path,
      ...(f.at.line.kind === "line" ? { line: f.at.line.line } : {}),
      subject: f.event,
      message: f.message,
      price: "dead-matcher",
      ...(brief === null ? {} : { brief }),
      harnesses: f.harnesses,
    };
  });

export const hookMatcher = defineRule({
  id: "hook-matcher",
  group: "nudge",
  bucket: "structural-closed",
  surface: ["hook"],
  defaultSeverity: "warn",
  cure: "edit",
  summary:
    "A hook matcher fires as written (no tool-name typo, no MCP pattern that reaches nothing or misses real server names).",
  detector: "hookMatcherIssues",
  upstreamPrevention: "compiled hook tool()/tools() matcher is typed",
  prices: ["dead-matcher"],
  findings,
});
