/**
 * Which agent states which optional fact in its dialect, its layout and its
 * hook protocol, for every agent the tests know: `"stated"`, or the proof that
 * the agent has no such thing. Where a stated fact comes from is another
 * question: `agent-facts.test-support.ts`.
 *
 * WHY IT EXISTS. An absent fact is legal: testbud then claims nothing. That made
 * a hole invisible, and an agent added later could take over its neighbour's
 * answer without anyone being asked (Cursor starts an agent file that Claude
 * Code skips). Here a new fact, or a new agent, does not compile until each agent
 * has answered. An issue number was an answer at first, and the fact that added
 * a refused manifest shipped with one for Codex: it refuses a broken manifest too,
 * and testbud graded that plugin A 100/100 (#1747).
 *
 * TO ANSWER: state the fact in the adapter, hold it to the real program, and
 * write `"stated"`. `stated-facts.test.ts` compares each cell with the adapter,
 * both ways. To close one of {@link OLDER_GAPS}, move it here the same way.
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
/** What an agent may say of a fact. "Nobody looked" is not among them. */
type Answer = typeof STATED | HasNone;

/* eslint-disable local/no-harness-names -- the two tables with a column per agent */
/**
 * What nobody has answered for, from before each fact needed all its answers, by
 * the issue that tracks it. It only shrinks: `scripts/check-old-facts-shrink.ts`
 * refuses a name the base branch does not have.
 */
export const OLDER_GAPS = {
  codex: {
    experimental_agentFiles: "#1718",
    experimental_sessionAgent: "#1718",
    experimental_enabledPlugins: "#1718",
    experimental_redirectTargets: "#1718",
    experimental_sources: "#1718",
  },
  copilot: {
    experimental_agentFiles: "#1717",
    experimental_frontmatterLoad: "#1717",
    experimental_mcpRunNames: "#1717",
    experimental_sessionAgent: "#1717",
    experimental_answerEffect: "#1717",
    experimental_enabledPlugins: "#1717",
    experimental_hookShellTool: "#1717",
    experimental_redirectTargets: "#1717",
    experimental_sources: "#1717",
  },
  cursor: {
    experimental_frontmatterLoad: "#1717",
    experimental_mcpRunNames: "#1717",
    experimental_sessionAgent: "#1717",
    experimental_answerEffect: "#1717",
    experimental_enabledPlugins: "#1717",
    experimental_hookSwitches: "#1717",
    experimental_redirectTargets: "#1717",
    experimental_sources: "#1717",
  },
} as const satisfies {
  readonly [A in AgentName]?: Readonly<Partial<Record<Fact, IssueRef>>>;
};
type OlderGap<A extends AgentName> = A extends keyof typeof OLDER_GAPS
  ? keyof (typeof OLDER_GAPS)[A]
  : never;

/** The agents that owe an answer about `F`: all of them, but for an older gap. */
type Owed<F extends Fact> = {
  readonly [A in AgentName as F extends OlderGap<A> ? never : A]: Answer;
};

export const STATED_FACTS = {
  experimental_agentFiles: {
    "claude-code": STATED,
    cursor: STATED,
  },
  experimental_frontmatterLoad: {
    "claude-code": STATED,
    codex: STATED,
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
  },
  experimental_sessionAgent: {
    "claude-code": STATED,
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
  },
  experimental_enabledPlugins: {
    "claude-code": STATED,
  },
  experimental_hookShellTool: {
    "claude-code": {
      none: "hook-block.real-agent.test.ts",
    },
    codex: { none: "surface-delivery.real-agent.test.ts" },
    cursor: STATED,
  },
  experimental_hookSwitches: {
    "claude-code": STATED,
    codex: STATED,
    copilot: STATED,
  },
  experimental_load: {
    "claude-code": STATED,
    codex: STATED,
    copilot: STATED,
    cursor: STATED,
  },
  experimental_readManifest: {
    "claude-code": STATED,
    codex: STATED,
    copilot: STATED,
    cursor: STATED,
  },
  experimental_redirectTargets: {
    "claude-code": STATED,
  },
  experimental_sources: {
    "claude-code": {
      none: "surface-loading.real-agent.test.ts",
    },
  },
} as const satisfies { readonly [F in Fact]: Owed<F> };
/* eslint-enable local/no-harness-names */

/** The agents that state a fact: a check of it owes each of them a real run. */
export type Stating<F extends Fact> = {
  [A in keyof (typeof STATED_FACTS)[F]]: (typeof STATED_FACTS)[F][A] extends typeof STATED
    ? A
    : never;
}[keyof (typeof STATED_FACTS)[F]];

/** What `agent` answers about `fact`; `undefined` for one of {@link OLDER_GAPS}. */
export const answerOf = (fact: Fact, agent: AgentName): Answer | undefined => {
  const answers: Readonly<Partial<Record<AgentName, Answer>>> =
    STATED_FACTS[fact];
  return answers[agent];
};
