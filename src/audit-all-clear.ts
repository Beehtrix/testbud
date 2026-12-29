/**
 * The all-clear line under an empty Fix first, and how much it may claim: a
 * line that reads "nothing broken" must not cover what no check read (#1244).
 * The lines under the rings live here too: they say what was not checked.
 */
import { unique } from "remeda";
import { unitNoun } from "./audit-fix-brief.js";
import type { FixSlot } from "./audit-fix-first.js";
import type { Paint } from "./term-render.js";
import { uncheckedHooks } from "./audit-wiring-claim.js";
import type { GradedView } from "./core/apply-rules.js";
import { pluralizeLabel } from "./score-core.js";
import { reportedTrifecta } from "./score-report.js";
import { checkedCoverage } from "./checked-files.js";
import { coverageLines } from "./coverage-lines.js";
import {
  dropsFrontmatter,
  unverifiedInstructions,
  type AuditAlert,
  type ScanReport,
} from "./scan.js";

/**
 * What an empty Fix first may claim. `unscored`: no grade, so no all-clear;
 * `dropped`: an alert above names a file whose frontmatter the agent ignores,
 * so no tick may stand under it;
 * `partial`: graded, but the instruction file's references, some hook lines, an
 * unknown hook event or whole files were not checked;
 * `full`: everything the audit reads was checked.
 */
export type Coverage = "unscored" | "dropped" | "partial" | "full";

/** How much an all-clear may cover, from the grade and the instruction file. */
export function coverageOf(graded: boolean, scan: GradedView<ScanReport>): Coverage {
  if (!graded) return "unscored";
  if (dropsFrontmatter(scan)) return "dropped";
  return unverifiedInstructions(scan).length > 0 ||
    uncheckedHooks(scan) !== null ||
    unknownEvents(scan).length > 0 ||
    checkedCoverage(scan).skipped.length > 0
    ? "partial"
    : "full";
}

/** The line an empty Fix first prints, or none when there is no grade. */
export function allClearLines(
  coverage: Coverage,
  paint: Paint,
): readonly string[] {
  const tick = paint("good", "✓");
  switch (coverage) {
    case "unscored":
      return [];
    case "dropped":
      return ["No other problem found in what was checked.", ""];
    case "partial":
      return [`${tick} Nothing broken found in what was checked.`, ""];
    case "full":
      return [`${tick} Nothing broken found.`, ""];
  }
}

/** The hook lines no ring speaks for, and how to check them. */
function uncheckedHookLines(scan: GradedView<ScanReport>, paint: Paint): readonly string[] {
  const unchecked = uncheckedHooks(scan);
  return unchecked === null
    ? []
    : [
        `ℹ ${unchecked}`,
        paint("muted", "  run them in a test: testbud test (runHook)"),
      ];
}

/** The hook events of the repository testbud does not know, each once. */
const unknownEvents = (scan: GradedView<ScanReport>): readonly string[] =>
  unique(scan.vocabularyNotes.flatMap((n) => n.unknownEvent ?? []));

/** The hook events testbud does not know: newer than it, or never fired. */
function unknownEventLines(scan: GradedView<ScanReport>, paint: Paint): readonly string[] {
  const events = unknownEvents(scan);
  return events.length === 0
    ? []
    : [
        `ℹ ${String(events.length)} hook ${pluralizeLabel(events.length, "event(s)")} testbud does not know: ${events.join(", ")}`,
        paint(
          "muted",
          "  newer than this testbud, or a wrong name that never fires",
        ),
      ];
}

const hookLines = (scan: GradedView<ScanReport>, paint: Paint): readonly string[] => [
  ...uncheckedHookLines(scan, paint),
  ...unknownEventLines(scan, paint),
];

/** The units that hold the trifecta only where the session lets them: no fix, no charge. */
function sessionTrifectaLines(scan: GradedView<ScanReport>, paint: Paint): readonly string[] {
  const units = reportedTrifecta(scan).filter((t) => !t.finding.unasked);
  const agents = units.filter((t) => t.kind === "subagent").length;
  return units.length === 0
    ? []
    : [
        `ℹ ${String(units.length)} ${unitNoun(units.length, agents)} could leak data if the session allows`,
        paint("muted", "  not graded · names: run with --verbose"),
      ];
}

/**
 * The lines under the rings: the hook lines no ring speaks for, the hook events
 * testbud does not know, the units that
 * are exposed only where the session lets them, then the severe alerts one line each and the rest counted on one line naming `--verbose`.
 */
export function underRingLines(
  scan: GradedView<ScanReport>,
  alerts: readonly AuditAlert[],
  paint: Paint,
): readonly string[] {
  const own = alerts.filter((a) => a.shown === "own-line");
  const rest = alerts.length - own.length;
  const pointer =
    rest === 0
      ? []
      : [
          paint(
            "muted",
            `ℹ ${String(rest)} info ${rest === 1 ? "finding" : "findings"}, not graded · run with --verbose`,
          ),
        ];
  const lines = [
    ...hookLines(scan, paint),
    ...sessionTrifectaLines(scan, paint),
    ...own.map((a) => a.line),
    ...skippedLines(scan),
    ...pointer,
  ];
  return lines.map((l) => `  ${l}`);
}

/** What was skipped, when something was; a run that skipped nothing says so under `--verbose`. */
function skippedLines(scan: GradedView<ScanReport>): readonly string[] {
  const coverage = checkedCoverage(scan);
  return coverage.skipped.length === 0 ? [] : coverageLines(coverage);
}

/** What the Fix first block is built from. */
export interface FixFirstInput {
  readonly slots: readonly FixSlot[];
  readonly fullReport: string | null;
  readonly coverage: Coverage;
}
