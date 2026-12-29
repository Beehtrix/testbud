/**
 * The scorers over a raw scan: each one with the shipped rules applied at their
 * defaults first, the way every caller of them does. A scorer takes no scan by
 * type, so a test imports it from here. Test-only; nothing in the library
 * imports it.
 */
import * as verdict from "../audit-verdict.js";
import * as audit from "../audit-score.js";
import * as plan from "../optimize.js";
import * as report from "../score-report.js";
import * as core from "../score-core.js";
import { gradedView, type GradedView } from "../core/apply-rules.js";
import { byDefaults } from "../overrides.js";
import { RULE_SET } from "../rules/index.js";
import type { ScanReport } from "../scan.js";

/** What a scan read back from JSON has lost: its functions. */
const NO_DISK = {
  repoPath: String,
  spokenPath: String,
  configsWiring: () => [],
  deadReferences: () => [],
  documentedCommands: () => ({ commands: [], project: {} }),
} satisfies Partial<ScanReport>;

/** `scan` with the shipped rules applied at their defaults. */
export const filtered = (scan: ScanReport) =>
  byDefaults(RULE_SET, { ...NO_DISK, ...scan });

/** What a scorer reads of `scan`. */
export const graded = (scan: ScanReport): GradedView<ScanReport> =>
  gradedView(filtered(scan));

/** `score`, given the raw scan. */
const over =
  <A extends readonly unknown[], T>(
    score: (r: GradedView<ScanReport>, ...rest: A) => T,
  ) =>
  (scan: ScanReport, ...rest: A): T =>
    score(graded(scan), ...rest);

export const auditScore = over(audit.auditScore);
export const optimize = over(plan.optimize);
export const scoreReport = over(report.scoreReport);
export const reportDeductions = over(core.reportDeductions);
export const ringDeductions = over(core.ringDeductions);
export const headline = over(core.headline);
export const headlineDerivation = over(core.headlineDerivation);
export const confidentBreakages = over(core.confidentBreakages);

export const computeVerdict = (o: {
  readonly report: ScanReport;
  readonly score: audit.AuditScore;
}): verdict.Verdict =>
  verdict.computeVerdict({ ...o, report: graded(o.report) });
