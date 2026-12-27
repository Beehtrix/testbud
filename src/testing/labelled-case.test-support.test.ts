/**
 * The judge of the labelled cases: each way a case must fail, and the ways it
 * must not. A judge that lets one through makes every case green for nothing.
 */
import { describe, expect, it } from "vitest";

import {
  parseCase,
  problemsOf,
  type Label,
  type LabelledCase,
  type PrintedFinding,
} from "./labelled-case.test-support.js";

const RULE = "some-rule";
const finding = (message: string, rule = RULE): PrintedFinding => ({
  rule,
  message: `[${rule}] ${message}`,
});
const label = (
  says: string,
  verdict: Label["verdict"],
  known?: number,
): Label => ({
  rule: RULE,
  says,
  verdict,
  ...(known === undefined ? {} : { known }),
});
/** A case whose first label is a defect the rule reports, so only the rest is on trial. */
const caseOf = (...labels: readonly Label[]): LabelledCase => ({
  about: "a case",
  harness: "any",
  rules: [RULE],
  files: {},
  labels: [label("real.md", "defect"), ...labels],
});
const REAL = finding("real.md is gone");

describe("a case passes", () => {
  it.each([
    ["a defect is reported", caseOf(), [REAL]],
    [
      "a false positive stays silent",
      caseOf(label("fine.md", "false-positive")),
      [REAL],
    ],
    [
      "a known false positive is still reported",
      caseOf(label("fine.md", "false-positive", 7)),
      [REAL, finding("fine.md is gone")],
    ],
    [
      "a known miss is still missed",
      caseOf(label("deep.md", "defect", 7)),
      [REAL],
    ],
    [
      "a rule it does not judge says something",
      caseOf(),
      [REAL, finding("anything", "another-rule")],
    ],
    [
      "a finding about several files is labelled with its count",
      caseOf(label("2 surface(s)", "defect")),
      [REAL, finding("2 surface(s) with no test")],
    ],
  ])("%s", (_, c, findings) => {
    expect(problemsOf(c, findings)).toEqual([]);
  });
});

/** One way a case must fail: what is in it, what the rule said, and the problem named. */
interface Failing {
  readonly when: string;
  readonly labels?: readonly Label[];
  readonly said: readonly PrintedFinding[];
  readonly problem: string;
}

const WRONG_RULE: readonly Failing[] = [
  {
    when: "a labelled false positive comes back",
    labels: [label("fine.md", "false-positive")],
    said: [REAL, finding("fine.md is gone")],
    problem: "was reported",
  },
  {
    when: "a defect is no longer reported",
    labels: [label("deep.md", "defect")],
    said: [REAL],
    problem: "was not reported",
  },
  {
    when: "a known false positive is fixed",
    labels: [label("fine.md", "false-positive", 7)],
    said: [REAL],
    problem: "delete `known: 7`",
  },
  {
    when: "a known miss is found",
    labels: [label("deep.md", "defect", 7)],
    said: [REAL, finding("deep.md is gone")],
    problem: "delete `known: 7`",
  },
  {
    when: "the rule says nothing at all",
    labels: [label("fine.md", "false-positive")],
    said: [],
    problem: "proves nothing",
  },
];

const WRONG_LABELS: readonly Failing[] = [
  {
    when: "a finding has no label",
    said: [REAL, finding("new.md is gone")],
    problem: "no label",
  },
  {
    when: "a finding has two labels",
    labels: [label("real.md is", "defect")],
    said: [REAL],
    problem: "2 labels",
  },
  {
    when: "a label matches two findings",
    said: [REAL, finding("real.md is also elsewhere")],
    problem: "matches 2 findings",
  },
  {
    when: "a count is left out of its label",
    labels: [label("surface(s)", "defect")],
    said: [REAL, finding("2 surface(s) with no test")],
    problem: "must start with the count 2",
  },
  {
    when: "a label names a rule the case does not judge",
    labels: [{ ...label("x", "false-positive"), rule: "another-rule" }],
    said: [REAL],
    problem: "not in `rules`",
  },
];

describe("a case fails when", () => {
  it.each([...WRONG_RULE, ...WRONG_LABELS])(
    "$when",
    ({ labels = [], said, problem }) => {
      expect(problemsOf(caseOf(...labels), said).join("\n")).toContain(problem);
    },
  );
});

it("a case with a misspelled key does not load", () => {
  const yaml = (key: string): string =>
    `about: a\nharness: h\nrules: [r]\nfiles: {}\nlabels:\n  - { rule: r, says: s, verdict: defect, ${key}: 1 }\n`;
  expect(parseCase(yaml("known")).labels[0].known).toBe(1);
  expect(() => parseCase(yaml("knwon"))).toThrow(/knwon/);
});
