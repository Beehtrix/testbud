/**
 * `subagent-frontmatter` — two defects of one block: a subagent with no `name`
 * or no `description`, and a `model:`/`color:` value one slip from a real one.
 * A mistyped model fails only when the agent is started, so it costs less; a
 * mistyped colour costs nothing, nor does a field the harness loads without.
 * See docs/rules/subagent-frontmatter.md.
 */
import { UNSURE, type WeightByKind } from "../core/weight-by-kind.js";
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

/** What a lacking field weighs, by what the harness does without it. */
const WEIGHT: WeightByKind<
  ScanInput["frontmatterIssues"][number]["load"],
  "frontmatter"
> = {
  "left-out": { price: "frontmatter" },
  loads: UNSURE,
  unknown: UNSURE,
};

/**
 * What a mistyped value weighs. What a wrong colour does shows only on a
 * person's screen, which no test can read: said, and free.
 */
const VALUE_WEIGHT: WeightByKind<
  ScanInput["frontmatterValueIssues"][number]["field"],
  "frontmatter-value"
> = {
  model: { price: "frontmatter-value" },
  color: UNSURE,
};

/**
 * The fix for an agent that will not register. Any other has nothing to
 * recommend beyond the finding: it may well dispatch (#1101).
 */
function fixOf(f: ScanInput["frontmatterIssues"][number]): Pick<Said, "fix"> {
  if (WEIGHT[f.load].price === undefined) return {};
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
      ...WEIGHT[f.load],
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
      ...VALUE_WEIGHT[f.field],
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
