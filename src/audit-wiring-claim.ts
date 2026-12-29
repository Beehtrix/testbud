/**
 * What the Integrity all-clear may claim: the kinds of named reference its checks
 * resolve, derived from the checks themselves so the sentence never names a
 * reference no check reads (a prose path, an npm script).
 */
import { uncountedIn, type GradedView } from "./core/apply-rules.js";
import type { ScanReport } from "./scan.js";
import { unmeasuredHookLines } from "./coverage-evidence.js";
import { PRINTED_GRADED_RINGS, pluralizeLabel } from "./score-core.js";

/**
 * `2 hand-written hook lines not checked`, or `null` when the audit left none:
 * lines testbud did not write are never read, so their scripts may be missing.
 * The count is the one `lint` prints.
 */
export function uncheckedHooks(
  scan: Pick<ScanReport, "hookInventory">,
): string | null {
  const n = unmeasuredHookLines(scan.hookInventory);
  return n === 0
    ? null
    : `${String(n)} hand-written hook ${pluralizeLabel(n, "line(s)")} not checked`;
}

/**
 * {@link uncheckedHooks} as the Structure ring's advisory finding, which `--json`,
 * the HTML report and `--verbose` render. It names a limit of the audit, not an
 * edit, so "Fix first" leaves it out; the first screen says it under the rings.
 */
export function uncheckedHooksFinding(
  scan: Pick<ScanReport, "hookInventory">,
): string | null {
  const unchecked = uncheckedHooks(scan);
  return unchecked === null
    ? null
    : `${unchecked}: testbud does not read what they run; a test that runs them (\`runHook\`, \`testbud test\`) checks them (advisory)`;
}

/** The kinds of named reference the Integrity rings resolved on this scan, deduplicated. */
export function wiringChecked(scan: GradedView<ScanReport>): readonly string[] {
  const keys = PRINTED_GRADED_RINGS.find((r) => r.label === "Integrity")?.keys;
  const kinds = Object.values(scan.prices)
    .filter((p) => keys?.includes(p.ring) === true)
    .map((p) => p.resolves);
  // "hooks" speaks for every hook line, so one unread line takes it back.
  const partial = uncheckedHooks(scan) !== null ? "hooks" : null;
  return [
    ...new Set(kinds.filter((k): k is string => k !== null && k !== partial)),
  ];
}

/**
 * The Integrity all-clear: `a, b and c all resolve`. It names the kinds of
 * reference only; whether the skills can trigger is the ring's number, and
 * `--verbose` prints the Triggering ring on its own line. A finding the config
 * keeps out of the grade may be one that does not resolve.
 */
export function wiringResolved(scan: GradedView<ScanReport>): string {
  const kinds = wiringChecked(scan);
  return kinds.length === 0 || uncountedIn(scan).length > 0
    ? "nothing broken in what was checked"
    : `${andList(kinds)} all resolve`;
}

/** `a, b and c`. */
function andList(items: readonly string[]): string {
  const last = items.at(-1) ?? "";
  return items.length < 2
    ? last
    : `${items.slice(0, -1).join(", ")} and ${last}`;
}
