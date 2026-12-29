/**
 * `lethal-trifecta` — a skill or subagent whose tools can read private data,
 * take in outside content and send data out: one prompt injection can leak a
 * secret (Meta's Rule of Two).
 *
 * WHAT COSTS POINTS: only a unit whose OWN file lets all three run with nobody
 * asked. The rest hold them only where the session lets them, the default of
 * nearly every skill (406 of 409 on 77 repositories), so they are shown and
 * never priced. That makes the price monotone too: a `tools:` list or a
 * `disallowed-tools:` line can only take tools away.
 *
 * OUT OF HOW MANY, AND UNDER WHICH HARNESS: a unit is exposed by the tools ONE
 * harness hands it, so its share is of the units that harness loads. Counted
 * over both, the clean skills of a second harness would dilute a real exposure
 * in the first. {@link assess} prices the harness it is worst under. See
 * docs/rules/lethal-trifecta.md.
 */
import { omit, sortBy } from "remeda";

import { namesLine } from "../core/finding-groups.js";
import type { NonEmpty } from "../core/harness-evidence.js";
import type { ClassCost } from "../core/price.js";
import {
  defineRule,
  type AnyFinding,
  type Finding,
  type ScanInput,
} from "../core/rule.js";
import { fixLine, sharedBySession } from "../core/trifecta-fix.js";

const findings = (scan: ScanInput): readonly Finding<"trifecta-unit">[] =>
  scan.trifectaFindings.map(({ name, path, id, finding, harnesses }) => ({
    kind: "finding",
    path,
    ...(id === undefined ? {} : { id }),
    subject: name,
    message: finding.message,
    // What the session leaves open is the reader's to weigh: free, and no defect.
    ...(finding.unasked
      ? { price: "trifecta-unit" as const }
      : { advisory: true as const }),
    ...(finding.cause === "session"
      ? { inherited: { edit: finding.edit } }
      : {}),
    harnesses,
  }));

/** What one harness's units cost: how many it is out of, and which are priced. */
interface Exposure {
  readonly harness: string;
  readonly priced: readonly AnyFinding[];
  readonly found: number;
  readonly assessed: number;
}

function exposureUnder(
  found: readonly AnyFinding[],
  { name, safetyUnits }: ScanInput["harnesses"][number],
): Exposure {
  const here = found.filter((f) => f.harnesses.includes(name));
  return {
    harness: name,
    priced: here.filter((f) => f.price !== undefined),
    found: here.length,
    // A finding always comes from a unit, so a scan made by hand with findings
    // and no units is still out of them.
    assessed: Math.max(safetyUnits, here.length),
  };
}

/** The costliest first; then the one with more units found, then by name. */
const worstFirst = (
  all: readonly Exposure[],
  costOf: ClassCost,
): readonly Exposure[] =>
  sortBy(
    all,
    [(e) => costOf("trifecta-unit", e.priced.length, e.assessed), "desc"],
    [(e) => e.found, "desc"],
    (e) => e.harness,
  );

/** The findings priced under the worst harness, out of the units it loads. */
function assess(
  found: readonly AnyFinding[],
  scan: ScanInput,
  costOf: ClassCost,
): {
  readonly findings: readonly AnyFinding[];
  readonly assessed: number;
} {
  const [worst] = worstFirst(
    scan.harnesses.map((h) => exposureUnder(found, h)),
    costOf,
  );
  return {
    findings: found.map((f): AnyFinding => {
      if (worst?.priced.includes(f)) return f;
      return omit(f, ["price"]);
    }),
    assessed: worst?.assessed ?? 0,
  };
}

const inherited = (found: NonEmpty<AnyFinding>): string => {
  const shared = sharedBySession(found.map((f) => f.inherited?.edit ?? ""));
  return `${fixLine(shared)} (${namesLine(found.map((f) => f.subject))})`;
};

export const lethalTrifecta = defineRule({
  id: "lethal-trifecta",
  group: "nudge",
  bucket: "structural-closed",
  surface: ["skill", "subagent"],
  defaultSeverity: "warn",
  cure: "edit",
  summary:
    "No unit's tools can read private data, take in outside content and send data out at once.",
  detector: "lethalTrifectaIssues",
  prices: ["trifecta-unit"],
  findings,
  assess,
  inherited,
});
