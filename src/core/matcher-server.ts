/**
 * The MCP server a hook matcher pins, against the names the tools of the
 * declared ones carry (`./mcp-run-names.ts`). A declared server by a name they do
 * not carry is a hook that misses it. One declared nowhere fires for people who
 * have it, so it is said and is no defect. Silent where nothing is declared, for
 * a built-in server and for a name that does not say its server.
 */
import type { HarnessDialect } from "./dialect.js";
import { formOf } from "./matcher-reach.js";
import {
  literalHead,
  nameIn,
  pinnedServer,
  type Spelling,
} from "./mcp-matcher.js";
import {
  declaresNone,
  mcpServerVerdict,
  type McpServersAround,
  type McpServerVerdict,
} from "./mcp-run-names.js";

/** Where a matcher is written: its harness, and the servers around it. */
export interface MatcherContext {
  readonly dialect: HarnessDialect;
  readonly around: McpServersAround;
}

/** What is wrong with the server, as a finding of `./hook-matcher.ts` holds it. */
interface ServerFinding {
  readonly matcher: string;
  readonly kind: "mcp-other-name" | "mcp-undeclared";
  readonly suggestion?: string;
  readonly message: string;
}

/** The server as the matcher spells it. */
interface Pinned {
  readonly matcher: string;
  readonly server: string;
  readonly prefix: string;
}

/** Which servers run, by the names their tools carry. */
interface Running {
  readonly dialect: HarnessDialect;
  readonly runs: (server: string) => boolean;
}

/** The matcher pins a declared server by a name its tools do not carry. */
function otherNameFinding(
  { matcher, server, prefix }: Pinned,
  runName: string,
): ServerFinding {
  // The prefix goes along: a server's name may occur in it (`mc` in `mcp__`).
  const real = `${prefix}${runName}`;
  const suggestion = matcher.replace(`${prefix}${server}`, () => real);
  return {
    matcher,
    kind: "mcp-other-name",
    suggestion,
    message: `Hook matcher "${matcher}" names server "${server}", but the tools of the one declared here start with \`${real}\`. Use "${suggestion}".`,
  };
}

function findingOf(
  pinned: Pinned,
  verdict: McpServerVerdict,
): ServerFinding | null {
  switch (verdict.kind) {
    case "runs":
    case "unknown":
      return null;
    case "never-runs":
      return otherNameFinding(pinned, verdict.runName);
    case "undeclared":
      return {
        matcher: pinned.matcher,
        kind: "mcp-undeclared",
        message: `Hook matcher "${pinned.matcher}" names MCP server "${pinned.server}", which is not declared here: the hook fires only for people who have that server.`,
      };
  }
}

/**
 * Whether a pattern reaches another server that runs. A name is compared whole;
 * a pattern matches anywhere in a tool's name unless it is anchored, so
 * `mcp__good__.*` reaches `good__other`, and `other_mcp__good` too, whose tools
 * hold `mcp__good__` further in.
 */
function reachesAnother(
  { matcher, server }: Omit<Pinned, "prefix">,
  spelling: Spelling,
  { dialect, runs }: Running,
): boolean {
  if (formOf(matcher, dialect).kind === "names") return false;
  const head = literalHead(matcher);
  const own = nameIn(spelling, server, "");
  const isReached = (start: string): boolean =>
    matcher.startsWith("^")
      ? start.startsWith(head)
      : start.includes(head) || start.endsWith(own);
  return spelling.servers.some(
    (other) =>
      other !== server && isReached(nameIn(spelling, other, "")) && runs(other),
  );
}

export function mcpServerFinding(
  matcher: string,
  spelling: Spelling,
  { around: { declared, by }, dialect }: MatcherContext,
): ServerFinding | null {
  const server = pinnedServer(matcher, spelling)?.server;
  if (server == null || declaresNone(declared)) return null;
  const verdictOn = (written: string): McpServerVerdict =>
    mcpServerVerdict({ written, as: "tool-name", by }, declared, dialect);
  const runs = (other: string): boolean => verdictOn(other).kind === "runs";
  if (reachesAnother({ matcher, server }, spelling, { dialect, runs }))
    return null;
  const { prefix } = spelling;
  return findingOf({ matcher, server, prefix }, verdictOn(server));
}
