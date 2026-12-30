/**
 * What is said of a hook's MCP server, over generated names: the ones that cost
 * a wrong finding were names nobody had typed into a table (`my.srv`, a server
 * called `good__other` beside one called `good`). The seed is fixed; to look
 * further, set `FUZZ_SEED` and `FUZZ_RUNS`.
 */
import * as fc from "fast-check";
import { expect, test } from "vitest";

import { sharedSuite } from "../testing/harnesses.test-support.js";
import { serverName } from "../testing/mcp-run-names.test-support.js";
import type { HarnessDialect } from "./dialect.js";
import { hookMatcherReach } from "./matcher-reach.js";
import { mcpServerFinding } from "./matcher-server.js";
import { nameIn, REGEX_META, spellingOf } from "./mcp-matcher.js";
import {
  mcpServersInToolNames,
  type DeclaredMcpNames,
  type McpServerMention,
} from "./mcp-run-names.js";

const params = {
  seed: Number(process.env.FUZZ_SEED ?? 20261230),
  numRuns: Number(process.env.FUZZ_RUNS ?? 2000),
};

const servers = fc.uniqueArray(serverName, { maxLength: 3 });
const plugin = fc.record({
  name: serverName,
  servers,
  enclosing: servers,
});

interface Hook {
  readonly by: McpServerMention["by"];
  readonly declared: DeclaredMcpNames;
}
/** Only a plugin's hook has a project around it: a project's is written in that project. */
const hook: fc.Arbitrary<Hook> = fc.oneof(
  plugin.map((p) => ({
    by: "plugin" as const,
    declared: { project: [], plugin: p },
  })),
  fc
    .record({
      project: servers,
      plugin: fc.option(fc.record({ name: serverName, servers }), {
        nil: undefined,
      }),
    })
    .map((declared) => ({ by: "project" as const, declared })),
);

/** The servers of the hook's sessions, by the names their tools carry. */
function running(
  dialect: HarnessDialect,
  { project, plugin: p }: DeclaredMcpNames,
): readonly string[] {
  const names = dialect.experimental_mcpRunNames;
  if (names === undefined) throw new Error("the dialect names no servers");
  const plugins = (p?.servers ?? []).map((server) =>
    names.pluginServer({ plugin: p?.name ?? "", server }),
  );
  return [...project, ...(p?.enclosing ?? []), ...plugins].map((server) =>
    names.inToolName(server),
  );
}

/** What is said of a matcher for `tool` of each server the names can mean. */
function saidOfEach(
  dialect: HarnessDialect,
  { by, declared }: Hook,
  tool: string,
) {
  const spelling = spelled(dialect, declared);
  return mcpServersInToolNames(declared, dialect).map((server) => {
    const matcher = nameIn(spelling, server, tool);
    const said = mcpServerFinding(matcher, spelling, {
      dialect,
      around: { by, declared },
    });
    return { server, matcher, said };
  });
}

/** The matchers that reach a tool of a running server and are charged all the same. */
function chargedWrongly(dialect: HarnessDialect, h: Hook, tool: string) {
  const spelling = spelled(dialect, h.declared);
  const tools = running(dialect, h.declared).map((s) =>
    nameIn(spelling, s, "ping"),
  );
  return saidOfEach(dialect, h, tool)
    .filter(({ matcher }) =>
      tools.some((t) => hookMatcherReach(matcher, t, dialect) === "selects"),
    )
    .filter(({ said }) => said !== null);
}

const calledUndeclared = (dialect: HarnessDialect, h: Hook) =>
  saidOfEach(dialect, h, ".*")
    .filter(({ server }) => !REGEX_META.test(server))
    .filter(({ said }) => said?.kind === "mcp-undeclared");

sharedSuite(
  "a hook's server, whatever the servers are called",
  ({ dialect }) => {
    // Guards: points taken for a hook that runs.
    test("a matcher that reaches a tool of a running server is not charged", async () => {
      await fc.assert(
        fc.property(hook, fc.constantFrom(".*", "ping", "p.*"), (h, tool) => {
          expect(chargedWrongly(dialect, h, tool)).toEqual([]);
        }),
        params,
      );
    });

    // Guards: "declared nowhere" said of a server that is declared here.
    test("a declared server is never called undeclared", async () => {
      await fc.assert(
        fc.property(hook, (h) => {
          expect(calledUndeclared(dialect, h)).toEqual([]);
        }),
        params,
      );
    });
  },
);

function spelled(dialect: HarnessDialect, declared: DeclaredMcpNames) {
  const spelling = spellingOf(
    dialect,
    mcpServersInToolNames(declared, dialect),
  );
  if (spelling === null) throw new Error("the dialect's tools have no prefix");
  return spelling;
}
