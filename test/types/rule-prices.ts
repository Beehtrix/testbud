/**
 * Type-level constraint: a point can be lost only through a finding of a rule
 * that declared the price (testbud#1658). A rule says what it may cost or that
 * it is free, a price exists in the table, a group that is never graded holds
 * only free rules, and a scorer takes no raw scan.
 *
 * Compiled with `tsc --noEmit` (npm run test:types); never executed.
 * `// @ts-expect-error` marks must-NOT-compile cases.
 */
import { auditScore } from "../../dist/audit-score.js";
import type { FilteredScan, GradedView } from "../../dist/core/apply-rules.js";
import { defineRule, type RuleSpec } from "../../dist/core/rule.js";
import type { ShippedRule } from "../../dist/rules/index.js";
import type { ScanReport } from "../../dist/scan-report.js";
import { headline } from "../../dist/score-core.js";

const base = {
  id: "fixture",
  group: "structural",
  bucket: "structural-closed",
  surface: ["skill"],
  defaultSeverity: "warn",
  cure: "edit",
  summary: "a fixture",
  detector: "fixture",
} as const;

const at = {
  kind: "finding",
  path: "a.md",
  subject: "a",
  message: "found",
  harnesses: ["one"],
} as const;

/** The planted cases below differ from this one in the one thing they get wrong. */
export const good = defineRule({
  ...base,
  prices: ["fence"],
  findings: () => [{ ...at, price: "fence" as const }],
}) satisfies ShippedRule;

export const undeclared = defineRule({
  ...base,
  prices: ["fence"],
  // @ts-expect-error -- the rule may charge `fence`, and this finding costs another price.
  findings: () => [{ ...at, price: "import" as const }],
});

export const chargesForFree = defineRule({
  ...base,
  prices: "free",
  // @ts-expect-error -- a free rule's finding carries no price.
  findings: () => [{ ...at, price: "fence" as const }],
});

export const unknownPrice = defineRule({
  ...base,
  prices: ["no-such-price"],
  // @ts-expect-error -- the table has no such price.
}) satisfies ShippedRule;

// @ts-expect-error -- a rule says what it costs, or that it is free.
export const unsaid: RuleSpec = { ...base };

export const none = defineRule({
  ...base,
  // @ts-expect-error -- an empty list is neither a price nor `free`.
  prices: [],
});

export const pricedInUngraded = defineRule({
  ...base,
  group: "experimental",
  prices: ["fence"],
  // @ts-expect-error -- a group that is never graded holds only free rules.
}) satisfies ShippedRule;

export const freeInUngraded = defineRule({
  ...base,
  group: "experimental",
  prices: "free",
}) satisfies ShippedRule;

export const scoresRaw = (
  raw: ScanReport,
  shown: FilteredScan<ScanReport>,
  graded: GradedView<ScanReport>,
): readonly unknown[] => [
  auditScore(graded),
  headline(graded),
  // @ts-expect-error -- a scan is no result of any rule.
  auditScore(raw),
  // @ts-expect-error -- a scan is no result of any rule.
  headline(raw),
  // @ts-expect-error -- the ungraded findings must be dropped first.
  auditScore(shown),
];
