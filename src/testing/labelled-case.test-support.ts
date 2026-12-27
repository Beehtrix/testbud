/**
 * LABELLED CASES — small made-up repositories in `test/labelled/*.yml` where
 * somebody read every finding of the judged rules and wrote down whether it is
 * right. `src/labelled-cases.test.ts` runs `lint` on each and hands what it
 * said to {@link problemsOf}, so a false positive that was labelled once
 * cannot come back, and neither can a miss.
 *
 * What a case cannot do is prove a rule precise: its author chose it. The
 * precision a graded rule needs comes from repositories the rule was not
 * written against (`docs/contributing/rules.md#measured-before-it-counts`).
 *
 * `known` marks what the rule gets wrong TODAY and the issue that will fix it.
 * It is a ratchet: once the rule gets it right, the case fails until `known`
 * is deleted.
 */
import { load } from "js-yaml";
import * as Schema from "effect/Schema";

const LabelSchema = Schema.Struct({
  rule: Schema.String,
  /** A part of the finding's message that tells it from every other finding. */
  says: Schema.String,
  verdict: Schema.Literals(["defect", "false-positive"]),
  /** The issue under which the rule gets this one wrong today. */
  known: Schema.optional(Schema.Int),
});

const CaseSchema = Schema.Struct({
  /** What the case shows, in one sentence. */
  about: Schema.String,
  harness: Schema.String,
  /** The rules it judges: every finding of these needs a label. */
  rules: Schema.NonEmptyArray(Schema.String),
  /** The folder `lint` runs in, when it is not the case's root. */
  runIn: Schema.optional(Schema.String),
  files: Schema.Record(Schema.String, Schema.String),
  /** Symbolic links: the link's path → the path it points to, both from the case's root. */
  links: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  labels: Schema.NonEmptyArray(LabelSchema),
});

export type Label = typeof LabelSchema.Type;
export type LabelledCase = typeof CaseSchema.Type;

/** A finding as `lint --json` prints it. */
export interface PrintedFinding {
  readonly rule: string;
  readonly message: string;
}

/** The case one YAML file holds; an unknown key or a wrong value throws. */
export const parseCase = (yaml: string): LabelledCase =>
  Schema.decodeUnknownSync(CaseSchema)(load(yaml), {
    onExcessProperty: "error",
  });

const isAbout = (label: Label, f: PrintedFinding): boolean =>
  label.rule === f.rule && f.message.includes(label.says);

/**
 * The number a finding about several files opens with ("2 surface(s) with no
 * test"), after its `[rule]` tag. Such a finding names no file, so a label that
 * leaves the number out would go on matching when one more file joins it.
 */
function countIn(f: PrintedFinding): string | null {
  const first = f.message.replace(`[${f.rule}] `, "").split(" ")[0] ?? "";
  return /^\d+$/.test(first) ? first : null;
}

/** What is wrong with the labels of one printed finding. */
function findingProblems(
  c: LabelledCase,
  f: PrintedFinding,
): readonly string[] {
  const labels = c.labels.filter((l) => isAbout(l, f));
  if (labels.length === 0) return [`no label for: ${f.message}`];
  if (labels.length > 1) return [`${labels.length} labels for: ${f.message}`];
  const count = countIn(f);
  if (count === null) return [];
  return labels
    .filter((l) => !l.says.startsWith(`${count} `))
    .map(
      (l) =>
        `"${l.says}" must start with the count ${count}, or it matches any number of files: ${f.message}`,
    );
}

/** What a rule does wrong today, said the way a failing case prints it. */
const WRONG: Readonly<Record<Label["verdict"], string>> = {
  defect: "is a defect and was not reported",
  "false-positive": "is a false positive and was reported",
};

/** What is wrong with what the rule did about one label. */
function labelProblems(
  label: Label,
  findings: readonly PrintedFinding[],
): readonly string[] {
  const named = `${label.rule} "${label.says}"`;
  const hits = findings.filter((f) => isAbout(label, f)).length;
  if (hits > 1) return [`${named} matches ${hits} findings, make it narrower`];
  const right = (hits === 1) === (label.verdict === "defect");
  if (label.known === undefined)
    return right ? [] : [`${named} ${WRONG[label.verdict]}`];
  return right
    ? [`${named} is right now: delete \`known: ${label.known}\``]
    : [];
}

/**
 * Whether the rule reported a real defect in this case. Without one, silence on
 * the false positives proves nothing: the rule may be off, or the file unread.
 */
const provedAlive = (
  c: LabelledCase,
  rule: string,
  findings: readonly PrintedFinding[],
): boolean =>
  c.labels.some(
    (l) =>
      l.rule === rule &&
      l.verdict === "defect" &&
      findings.some((f) => isAbout(l, f)),
  );

/** Everything that makes a case fail; empty when the rules did what its labels say. */
export function problemsOf(
  c: LabelledCase,
  printed: readonly PrintedFinding[],
): readonly string[] {
  const judged = printed.filter((f) => c.rules.includes(f.rule));
  return [
    ...c.labels
      .filter((l) => !c.rules.includes(l.rule))
      .map((l) => `${l.rule} has a label and is not in \`rules\``),
    ...judged.flatMap((f) => findingProblems(c, f)),
    ...c.labels.flatMap((l) => labelProblems(l, judged)),
    ...c.rules
      .filter((rule) => !provedAlive(c, rule, judged))
      .map(
        (rule) =>
          `${rule} reported no defect here, so its silence proves nothing`,
      ),
  ];
}
