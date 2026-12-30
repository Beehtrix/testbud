/**
 * `lethal-trifecta` — a skill or subagent whose tools can read private data,
 * take in outside content and send data out: one prompt injection can leak a
 * secret (Meta's Rule of Two).
 *
 * FREE until its findings are proven: shown, and no points. That the agent runs
 * the tools without asking is a fact (`unit-approvals.binary.test.ts`); that text a
 * stranger wrote reaches the unit is assumed of every unit with a shell, and no
 * header says it. Of 42 findings checked by hand 20 were worth fixing (48%).
 * TODO(#1696): give it a price once what it charges is right at least 90% of the time.
 * TODO(#1686): the fix it prints removes the `Bash` the skill's own steps use.
 *
 * TWO KINDS OF FINDING: a unit whose OWN file lets all three run with nobody
 * asked, and one that holds them only where the session lets it, the default of
 * nearly every skill (406 of 409 on 77 repositories).
 * See docs/rules/lethal-trifecta.md.
 */
import { namesLine } from "../core/finding-groups.js";
import type { NonEmpty } from "../core/harness-evidence.js";
import {
  defineRule,
  type AnyFinding,
  type Finding,
  type ScanInput,
} from "../core/rule.js";
import { fixLine, sharedBySession } from "../core/trifecta-fix.js";
import { ADVICE, type WeightByKind } from "../core/weight-by-kind.js";

type Cause = ScanInput["trifectaFindings"][number]["finding"]["cause"];

const WEIGHTS = {
  session: ADVICE,
  fence: ADVICE,
  unit: ADVICE,
} as const satisfies WeightByKind<Cause, never>;

const findings = (scan: ScanInput): readonly Finding<Cause>[] =>
  scan.trifectaFindings.map(({ name, path, id, finding, harnesses }) => ({
    kind: "finding",
    path,
    ...(id === undefined ? {} : { id }),
    subject: name,
    message: finding.message,
    weighedAs: finding.cause,
    ...(finding.cause === "session"
      ? { inherited: { edit: finding.edit } }
      : {}),
    harnesses,
  }));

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
  weights: WEIGHTS,
  findings,
  inherited,
});
