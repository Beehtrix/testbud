/**
 * `subagent-tool-contract` — a tool a subagent lists that never reaches it: a
 * typo, a name the harness retired, or one it withholds from every subagent.
 * The entry is dropped without a word and the agent works without the tool.
 *
 * One finding per agent that lists the name, because each file is fixed; one
 * MISTAKE per name, because that is what the author got wrong (#1100). See
 * docs/rules/subagent-tool-contract.md.
 */
import {
  defineRule,
  type Finding,
  type ScanInput,
  type ToolNameIssue,
} from "../core/rule.js";

/** Why the name does not reach the agent, and the edit, by verdict. */
function says(t: ToolNameIssue): { why: string; edit: string } {
  switch (t.verdict) {
    case "withheld":
      return { why: "which an agent never gets", edit: "remove it" };
    case "retired":
      return {
        why: "a tool that no longer exists",
        edit:
          t.replacedBy === undefined ? "remove it" : `use "${t.replacedBy}"`,
      };
    case "unrecognised":
    case "available":
    case "conditional":
      return {
        why: "which is not a real tool",
        edit: t.suggestion === null ? "remove it" : `use "${t.suggestion}"`,
      };
  }
}

const editOf = (agent: string, t: ToolNameIssue): string =>
  t.suggestion
    ? `In "${agent}", change the tool "${t.tool}" to "${t.suggestion}". As written it isn't a real tool, so it's dropped and the agent can't use it.`
    : `In "${agent}", remove or correct the tool "${t.tool}". It isn't an available tool, so it's silently dropped from the contract.`;

/** `plugin:agent` as a sentence names it: the last part. */
const bareName = (name: string): string => name.split(":").at(-1) ?? name;

const findings = (scan: ScanInput): readonly Finding<"dead-tool">[] =>
  scan.agents.flatMap(({ name, path, id, toolIssues }) =>
    toolIssues.map((t) => {
      const { why, edit } = says(t);
      return {
        kind: "finding" as const,
        path,
        ...(id === undefined ? {} : { id }),
        subject: name,
        message: t.message,
        price: "dead-tool" as const,
        mistake: t.tool,
        fix: {
          surface: name,
          cause: t.message,
          edit: editOf(name, t),
          confidence: "likely" as const,
        },
        brief: {
          problem: `subagent ${bareName(name)} asks for "${t.tool}", ${why}`,
          edit,
        },
        harnesses: t.harnesses,
      };
    }),
  );

export const subagentToolContract = defineRule({
  id: "subagent-tool-contract",
  group: "structural",
  bucket: "structural-closed",
  surface: ["subagent"],
  defaultSeverity: "warn",
  cure: "edit",
  summary: "A subagent's tools: are all real (no never-available / typo).",
  detector: "verifyToolContract / scoredIssues",
  upstreamPrevention:
    "typed experimental_agent() vocabulary + compileAgent: an unknown tool is a tsc/compile error",
  prices: ["dead-tool"],
  findings,
});
