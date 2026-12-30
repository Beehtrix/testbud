/**
 * The words an adapter says in `HarnessDialect.experimental_agentFiles`; what is
 * done with them is `agent-files.ts`.
 */

/**
 * Who loads an agent file: only the project it sits in (a `project`
 * folder of the layout, read by whoever works in the repo), or a plugin (its own
 * directories, or a file its manifest lists).
 *
 * @beta
 */
export type AgentFileScope = "project" | "plugin";

/**
 * What the harness does with a file in an agents directory whose frontmatter
 * has no `name`: reads it as documentation and skips it, or registers it.
 *
 * @beta
 */
export type UnnamedAgentFile = "documentation" | "agent";

/**
 * What a harness makes of an agents-directory file whose frontmatter sets no
 * `description`: one it leaves out of the session, or a subagent nobody
 * described. Not a closed set: a minor release may add one.
 *
 * @beta
 */
export type UndescribedAgentFile = "not-loaded" | "agent";

/**
 * A harness's agent-registration rules, with the vendor artifact they were
 * read from.
 *
 * @beta
 */
export interface AgentFileRules {
  /** What an unnamed file is, per scope. */
  readonly unnamed: Readonly<Record<AgentFileScope, UnnamedAgentFile>>;
  /** What an undescribed file is, per scope. Absent: not known, so nothing is charged for one. */
  readonly undescribed?: Readonly<Record<AgentFileScope, UndescribedAgentFile>>;
  /** e.g. `"code.claude.com/docs/en/sub-agents, read 2026-12-09"`. */
  readonly capturedFrom: string;
}
