/**
 * `subagent-frontmatter` — two defects of one block: a subagent with no `name`
 * or no `description`, which a harness skips or loads under its file name, and
 * a `model:`/`color:` value one slip from a real one, which it ignores. The
 * second still runs, so it costs less. See docs/rules/subagent-frontmatter.md.
 */
import {
  defineRule,
  type Finding,
  type FindingPlace,
  type ScanInput,
} from "../core/rule.js";

type Said = Finding<"frontmatter" | "frontmatter-value">;

/** The file, and which entry of it. */
const labelOf = ({ path, id }: FindingPlace): string =>
  id === undefined ? path : `${path}#${id}`;

/** Its entry's name, or the file's own: a missing name is the defect here. */
const subjectOf = ({ path, id }: FindingPlace): string =>
  id ?? path.split("/").at(-1) ?? path;

/**
 * The fix for an agent that will not register. One with no `name` that is still
 * an agent loads under its file name, so it does dispatch: nothing to recommend
 * beyond the finding (#1101).
 */
function fixOf(f: ScanInput["frontmatterIssues"][number]): Pick<Said, "fix"> {
  if (f.missing.includes("name")) return {};
  return {
    fix: {
      surface: f.path,
      cause: `agent ${labelOf(f)} is ${f.message}`,
      edit: `Add the missing ${f.missing.join(" + ")} to "${f.path}". A subagent without it won't register, so it can never be dispatched.`,
      confidence: "likely",
    },
  };
}

const findings = (scan: ScanInput): readonly Said[] => [
  ...scan.frontmatterIssues.map(
    (f): Said => ({
      kind: "finding",
      path: f.path,
      ...(f.id === undefined ? {} : { id: f.id }),
      subject: subjectOf(f),
      message: f.message,
      price: "frontmatter",
      ...fixOf(f),
      harnesses: f.harnesses,
    }),
  ),
  ...scan.frontmatterValueIssues.map(
    (f): Said => ({
      kind: "finding",
      path: f.path,
      ...(f.id === undefined ? {} : { id: f.id }),
      subject: subjectOf(f),
      message: f.message,
      price: "frontmatter-value",
      harnesses: f.harnesses,
    }),
  ),
];

export const subagentFrontmatter = defineRule({
  id: "subagent-frontmatter",
  group: "structural",
  bucket: "structural-closed",
  surface: ["subagent"],
  defaultSeverity: "warn",
  cure: "edit",
  summary: "A subagent has required name/description + valid model/color.",
  detector: "frontmatterIssuesFor",
  upstreamPrevention: "compileAgent emits the required frontmatter",
  prices: ["frontmatter", "frontmatter-value"],
  findings,
});
