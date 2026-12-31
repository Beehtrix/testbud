/**
 * Which agent states which optional fact in its dialect, its layout and its
 * hook protocol, for every agent the tests know: `"stated"`, the issue that
 * tracks the hole, or the proof that the agent has no such thing. Where a stated
 * fact comes from is another question: `agent-facts.test-support.ts`.
 *
 * WHY IT EXISTS. An absent fact is legal: testbud then claims nothing. That made
 * a hole invisible, and an agent added later could take over its neighbour's
 * answer without anyone being asked (Cursor starts an agent file that Claude
 * Code skips). Here a new fact, or a new agent, does not compile until each cell
 * is filled, and a hole does not compile without its issue. It covered the dialect
 * alone at first, and a layout fact slipped by: Codex refuses a broken plugin
 * manifest, and testbud graded that plugin A 100/100 (#1747).
 *
 * TO CLOSE A HOLE: state the fact in the adapter, hold it to the real program,
 * and write `"stated"`. `stated-facts.test.ts` compares each cell with the
 * adapter, both ways, so a closed hole cannot stay on the list.
 *
 * NOT COVERED: {@link OLDER_FIELDS}, and the runtime and the mock model, which
 * only an agent testbud drives has.
 */
import type { OptionalKeys } from "ts-essentials";

import type { HarnessDialect } from "../core/dialect.js";
import type { HookProtocol } from "../core/hook-protocol.js";
import type { PluginLayout } from "../core/layout.js";
import type { IssueRef } from "../harness-suite.js";
import type { AGENTS } from "./harnesses.test-support.js";

/**
 * The optional fields older than the table, which no agent has to answer for
 * (#1714). `scripts/check-old-facts-shrink.ts` refuses a new name: a new field
 * gets a row in {@link STATED_FACTS}.
 */
export const OLDER_FIELDS = {
  dialect: [
    "knownMcpServers",
    "noEffectHookEvents",
    "permissionDecisionHookEvents",
    "sideEffectingTools",
    "unboundedTools",
    "hookEventVocabulary",
    "instructionBudget",
    "onDemandFileLimit",
    "skillListing",
    "eventCapabilities",
    "subagentToolVocabulary",
    "mainSessionAgentKeys",
  ],
  layout: [
    "rules",
    "settings",
    "hookFiles",
    "marketplaces",
    "folderInstructionFiles",
    "manifestSurfaces",
    "lspServers",
    "outputStyles",
    "skillDiscovery",
    "hookScriptsDir",
    "projectRootTokens",
    "hookFailureWiring",
    "initRows",
  ],
  hookProtocol: [
    "matcherStyle",
    "haltsTurnField",
    "condition",
    "canary",
    "initHooks",
    "projectDirExpr",
    "projectDirBase",
    "legacyInitHooks",
    "legacyHookPlugin",
    "writtenHooksDoNotRun",
    "mergeInitHooks",
  ],
} as const satisfies {
  readonly dialect: readonly OptionalKeys<HarnessDialect>[];
  readonly layout: readonly OptionalKeys<PluginLayout>[];
  readonly hookProtocol: readonly OptionalKeys<HookProtocol>[];
};
type Older = (typeof OLDER_FIELDS)[keyof typeof OLDER_FIELDS][number];

/** A fact an adapter may leave out. */
export type Fact = Exclude<
  | OptionalKeys<HarnessDialect>
  | OptionalKeys<PluginLayout>
  | OptionalKeys<HookProtocol>,
  Older
>;
type AgentName = (typeof AGENTS)[number]["name"];

const STATED = "stated";
/** The agent has no such thing: named by the test that asks the real program. */
interface HasNone {
  readonly none: `${string}.real-agent.test.ts`;
}

/* eslint-disable local/no-harness-names -- the one table with a column per agent */
export const STATED_FACTS = {
  experimental_agentFiles: {
    "claude-code": STATED,
    codex: "#1718",
    copilot: "#1717",
    cursor: STATED,
  },
  experimental_frontmatterLoad: {
    "claude-code": STATED,
    codex: STATED,
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_hookMatcherSubjects: {
    "claude-code": STATED,
    codex: STATED,
    copilot: STATED,
    cursor: STATED,
  },
  experimental_mcpRunNames: {
    "claude-code": STATED,
    codex: STATED,
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_sessionAgent: {
    "claude-code": STATED,
    codex: "#1718",
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_skillLoad: {
    "claude-code": STATED,
    codex: STATED,
    copilot: STATED,
    cursor: STATED,
  },
  experimental_answerEffect: {
    "claude-code": STATED,
    codex: STATED,
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_enabledPlugins: {
    "claude-code": STATED,
    codex: "#1718",
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_hookShellTool: {
    "claude-code": {
      none: "hook-block.real-agent.test.ts",
    },
    codex: { none: "surface-delivery.real-agent.test.ts" },
    copilot: "#1717",
    cursor: STATED,
  },
  experimental_hookSwitches: {
    "claude-code": STATED,
    codex: STATED,
    copilot: STATED,
    cursor: "#1717",
  },
  experimental_load: {
    "claude-code": STATED,
    codex: STATED,
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_readManifest: {
    "claude-code": STATED,
    codex: "#1747",
    copilot: "#1747",
    cursor: {
      none: "cursor-manifest.real-agent.test.ts",
    },
  },
  experimental_redirectTargets: {
    "claude-code": STATED,
    codex: "#1718",
    copilot: "#1717",
    cursor: "#1717",
  },
  experimental_sources: {
    "claude-code": {
      none: "surface-loading.real-agent.test.ts",
    },
    codex: "#1718",
    copilot: "#1717",
    cursor: "#1717",
  },
} as const satisfies Readonly<
  Record<Fact, Readonly<Record<AgentName, typeof STATED | IssueRef | HasNone>>>
>;
/* eslint-enable local/no-harness-names */

/** The agents that state a fact: a check of it owes each of them a real run. */
export type Stating<F extends Fact> = {
  [A in AgentName]: (typeof STATED_FACTS)[F][A] extends typeof STATED
    ? A
    : never;
}[AgentName];
