/**
 * Which markdown files under an agents directory a harness REGISTERS as
 * subagents — a harness fact, recorded on the dialect
 * (`HarnessDialect.experimental_agentFiles`) and read by the scan before any
 * agent is counted, charged or graded.
 *
 * The answer depends on SCOPE. Claude Code reads a file in a project's own
 * agents directory with no `name` as documentation and skips it, while a
 * plugin's agents directory loads every file, unnamed ones under their file
 * name. Measured on claude 2.1.340, 2026-12-09, from the agent list a session's
 * `init` event reports: in project scope only the named files registered; in
 * plugin scope every file did, `README` included. Counting the project README
 * as an agent charged it "missing required frontmatter", told the author to
 * name it, and counted it in the Safety ring (#1123).
 *
 * A dialect without the rules has every file read as an agent, and nothing
 * charged for the fields one lacks.
 */
import {
  loadFrontmatter,
  loadedFields,
  type FrontmatterDialect,
} from "./frontmatter-read.js";
import { foldersOf, projectHome } from "./layout-lists.js";
import type { PluginLayout } from "./layout.js";
import type {
  AgentFileRules,
  AgentFileScope,
  UndescribedAgentFile,
  UnnamedAgentFile,
} from "./agent-file-rules.js";

/** The one dialect fact {@link agentFileVerdict} reads, beside the frontmatter rules. */
export interface AgentFileDialect extends FrontmatterDialect {
  readonly experimental_agentFiles?: AgentFileRules;
}

/** Whether the harness registers a file as an agent, and why not when it does not. */
export type AgentFileVerdict =
  | { readonly kind: "agent" }
  | { readonly kind: "documentation"; readonly scope: AgentFileScope };

/**
 * Whether the harness registers this file as an agent. Only a file with no
 * `name` is in question; one whose frontmatter the harness drops is still an
 * attempt at an agent, and the malformed-frontmatter check speaks for it.
 */
export function agentFileVerdict(
  markdown: string,
  scope: AgentFileScope,
  dialect: AgentFileDialect,
): AgentFileVerdict {
  const rules = dialect.experimental_agentFiles;
  if (rules?.unnamed[scope] !== "documentation") return { kind: "agent" };
  const verdict = loadFrontmatter(markdown, dialect);
  if (verdict.kind === "dropped") return { kind: "agent" };
  return hasName(loadedFields(verdict).data)
    ? { kind: "agent" }
    : { kind: "documentation", scope };
}

/** A `name` the harness can read: present and not blank. */
function hasName(data: Readonly<Record<string, unknown>> | null): boolean {
  const name = data?.name;
  if (name === undefined || name === null) return false;
  return typeof name !== "string" || name.trim() !== "";
}

/** A field of a subagent file's header that a harness may ask for. */
type AgentField = "name" | "description";

/** What becomes of an agent file, as far as its fields decide it. */
export type AgentLoad =
  | { readonly kind: "loads"; readonly lacks: readonly AgentField[] }
  /**
   * `lacks` holds the fields the harness wanted, never none. It is charged, so
   * it cannot be said without the measurement it rests on.
   */
  | {
      readonly kind: "left-out";
      readonly lacks: readonly AgentField[];
      readonly capturedFrom: string;
    }
  /** The dialect does not say what the harness does without one of `lacks`. */
  | { readonly kind: "unknown"; readonly lacks: readonly AgentField[] };

/** Whether a file that lacks a field is an agent, by the word its dialect has for it. */
const IS_AGENT: Readonly<
  Record<UnnamedAgentFile | UndescribedAgentFile, boolean>
> = { agent: true, documentation: false, "not-loaded": false };

/** Whether the harness loads a file that lacks `field`; `undefined` when nobody said. */
function loadsWithout(
  field: AgentField,
  scope: AgentFileScope,
  { unnamed, undescribed }: AgentFileRules,
): boolean | undefined {
  const word = field === "name" ? unnamed[scope] : undescribed?.[scope];
  return word && IS_AGENT[word];
}

/**
 * Whether the harness loads an agent file with these fields. One that lacks a
 * field and loads is a thing to say, not a subagent that is missing; and where
 * the dialect is silent nothing is claimed.
 */
export function agentLoad(
  fields: Readonly<Partial<Record<AgentField, string>>>,
  scope: AgentFileScope,
  { experimental_agentFiles: rules }: AgentFileDialect,
): AgentLoad {
  const lacks = (["name", "description"] as const).filter(
    (field) => (fields[field] ?? "") === "",
  );
  if (lacks.length === 0) return { kind: "loads", lacks };
  if (rules === undefined) return { kind: "unknown", lacks };
  const loads = (field: AgentField) => loadsWithout(field, scope, rules);
  const wanted = lacks.filter((field) => loads(field) === false);
  const { capturedFrom } = rules;
  if (wanted.length > 0)
    return { kind: "left-out", lacks: wanted, capturedFrom };
  return { kind: lacks.every(loads) ? "loads" : "unknown", lacks };
}

/** One line for a file the harness reads as documentation. */
export function describeAgentNotLoaded(path: string): string {
  return `${path}: not loaded, no \`name\` in its frontmatter — the harness reads it as documentation, not a subagent`;
}

function agentFolderProblems(layout: PluginLayout): readonly string[] {
  if (foldersOf(layout, "agent").length === 0)
    return ["the layout has no agent surface for the rules to apply to"];
  return projectHome(layout, "agent") === null
    ? [
        "needs a `project` folder in `layout.surfaces.agent`: without it no file is in project scope",
      ]
    : [];
}

/**
 * What is wrong with a dialect's rules against its layout, one line each:
 * rules with no agent surface to apply to, a project rule with no project
 * scope, no `capturedFrom`. Read by the adapter conformance kit.
 */
export function agentFileRuleProblems(
  rules: AgentFileRules | undefined,
  layout: PluginLayout,
): readonly string[] {
  if (rules === undefined) return [];
  return [
    ...agentFolderProblems(layout),
    ...(rules.capturedFrom.trim() === ""
      ? ["needs `capturedFrom`: the vendor page or probe it was read from"]
      : []),
  ];
}
