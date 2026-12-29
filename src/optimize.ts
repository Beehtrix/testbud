/**
 * The per-repo harness optimizer's DETERMINISTIC spine — folded INLINE into the
 * default `testbud audit` report (each finding carries its fix; NOT its own
 * `optimize` verb, and no longer a `--fix-plan` flag: until the measured A/B half
 * lands, an "optimizer" that only re-prints audit's findings doesn't earn a
 * separate surface; see research/roadmap.md §P2 "reconsider an `optimize` verb").
 *
 * A2 in the measurement-authority pivot is the ADOPTION product: measure a user's
 * own skills/model/rules on their tasks and recommend add/drop/swap with a MEASURED
 * delta. The measured delta is the real-model layer (gated on the Pro/Max
 * subscription, costs tokens); this v0 ships the deterministic HALF — the free
 * pre-filter that runs on every commit with no model.
 *
 * It answers "what should I fix in my harness, and why" using only the findings
 * of the lint rules: each carries its own cause and edit (`Finding.fix`), so a
 * recommendation is a finding read aloud and nothing here re-detects. The result
 * is a prioritized, typed action list — the spine the measured A/B (the
 * behavioral delta) stacks on.
 *
 * This is the "linting as a free pre-filter to measurement" thesis made a command:
 * clear the structural dead-ends a model can't help with FIRST (free, certain),
 * THEN spend tokens measuring whether the structurally-clean skills earn their keep.
 *
 * Distinct from `testbud explain` (which diagnoses ONE underperforming surface a
 * measurement flagged): `optimize` is the whole-repo adoption view — health score +
 * the ranked fix list + the hand-off to the measured layer. Same findings, the
 * optimization framing. See research/measurement-authority.md (A2) + roadmap §P1.
 */
import { uncheckedHooks } from "./audit-wiring-claim.js";
import { sortBy } from "remeda";

import type { AnyFinding, FindingFix } from "./core/rule.js";
import { gradeFor, headlineDerivation } from "./score-core.js";
import {
  isEmptyMachine,
  scoreReport,
  type PluginScore,
} from "./score-report.js";
import type { Held } from "./core/held.js";
import type { ScanReport } from "./scan.js";
import type { GradedView, Scored } from "./core/apply-rules.js";

/**
 * The action a recommendation asks for. Every rule says `"fix"`;
 * `"differentiate"` stays readable because reports of schema v8 carry it.
 */
export type OptimizeAction = "fix" | "differentiate";

export type Recommendation = Held<{
  /** The affected surface (a skill/agent/hook name or path, or an `a ↔ b` pair). */
  readonly surface: string;
  readonly action: OptimizeAction;
  /** The deterministic cause (the detector's own message — no drift). */
  readonly rationale: string;
  /** A single, actionable fix. */
  readonly fix: string;
  /** The lint rule that found it (open `docs/rules/<detector>.md`). */
  readonly detector: string;
  readonly confidence: FindingFix["confidence"];
}>;

export interface OptimizeReport {
  readonly dir: string;
  /**
   * Structural-health score 0–100 (the same `scoreReport` the leaderboard
   * uses), or `null` when there was nothing testbud checks.
   */
  readonly score: number | null;
  readonly grade: PluginScore["grade"];
  /** The line under the grade showing its arithmetic, as `audit` prints it. */
  readonly derivation: string | null;
  /** The free deterministic fixes, `likely` dead-ends first. */
  readonly recommendations: readonly Recommendation[];
  /**
   * No loadable surface at all (not a plugin, or a broken load) — distinct from a
   * clean-and-loaded harness with zero findings, so the formatter doesn't call an
   * EMPTY machine "clean". Mirrors `scoreReport`'s empty-machine case.
   */
  readonly empty: boolean;
  /** Hook lines no check read (`uncheckedHooks`); `null`: none. */
  readonly unchecked: string | null;
}

/** A finding that carries its own fix, and the rule that reports it. */
export interface Fixable {
  readonly rule: string;
  readonly finding: AnyFinding & { readonly fix: FindingFix };
}

const hasFix = (f: AnyFinding): f is Fixable["finding"] => f.fix !== undefined;

/** Every finding with a fix, the certain dead ends before the possible ones. */
export const fixableFindings = (r: Scored): readonly Fixable[] =>
  sortBy(
    r.findings.flatMap(({ rule, findings }) =>
      findings.filter(hasFix).map((finding) => ({ rule, finding })),
    ),
    ({ finding }) => (finding.fix.confidence === "likely" ? 0 : 1),
  );

const recommend = ({ rule, finding }: Fixable): Recommendation => ({
  surface: finding.fix.surface,
  action: "fix",
  rationale: finding.fix.cause,
  fix: finding.fix.edit,
  detector: rule,
  confidence: finding.fix.confidence,
  harnesses: finding.harnesses,
});

/**
 * Turn a scan report into a prioritized optimization plan: the structural-health
 * score + a typed recommendation per finding that carries a fix. Pure over the
 * report.
 */
export function optimize(report: GradedView<ScanReport>): OptimizeReport {
  const { score } = scoreReport(report);
  const recommendations = fixableFindings(report).map(recommend);
  return {
    dir: report.dir,
    score,
    grade: score === null ? null : gradeFor(score),
    derivation: isEmptyMachine(report) ? null : headlineDerivation(report),
    recommendations,
    empty: isEmptyMachine(report),
    unchecked: uncheckedHooks(report),
  };
}

const ACTION_LABEL: Record<OptimizeAction, string> = {
  fix: "FIX",
  differentiate: "DIFFERENTIATE",
};

const measureHint = (dir: string): string =>
  `\`testbud measure ${dir} --prompts=<file>\` — real-model, runs on your subscription`;

/**
 * Just the deterministic fix list (no score header) — folded into the default
 * `testbud audit` report so every finding carries its fix inline (replaces the
 * former `--fix-plan`/`--explain` flags). Empty string when there's nothing to
 * fix (or no loadable surface), so the caller can skip the section entirely.
 */
export function formatRecommendations(rep: OptimizeReport): string {
  if (rep.empty || rep.recommendations.length === 0) return "";
  const lines: string[] = [
    `${String(rep.recommendations.length)} deterministic fix(es) — free, no model:`,
    "",
  ];
  for (const r of rep.recommendations) {
    const mark = r.confidence === "likely" ? "✗" : "⚠";
    lines.push(`${mark} [${ACTION_LABEL[r.action]}] ${r.surface}`);
    lines.push(`    why: ${r.rationale}  [${r.detector}]`);
    lines.push(`    →    ${r.fix}`);
  }
  return lines.join("\n");
}

/** The health line, and the arithmetic line under it when there is one. */
function optimizeHead(rep: OptimizeReport): string {
  const health =
    rep.score === null
      ? `Harness health: not scored — ${rep.dir}`
      : `Harness health: ${String(rep.score)}/100 (${gradeFor(rep.score)}) — ${rep.dir}`;
  return rep.derivation === null ? health : `${health}\n  ${rep.derivation}`;
}

/** What an empty plan may claim, limited to what was checked. */
function clearPhrase(unchecked: string | null): string {
  return unchecked === null
    ? "the structure is clean"
    : `in what was checked (${unchecked})`;
}

/** Render an optimization plan for the CLI. */
export function formatOptimize(rep: OptimizeReport): string {
  const head = optimizeHead(rep);
  if (rep.empty) {
    return `${head}\n\nNothing loaded — this isn't a plugin/harness, or the load failed. Point optimize at a dir with a CLAUDE.md/AGENTS.md, skills, agents, or hooks.`;
  }
  if (rep.recommendations.length === 0) {
    return `${head}\n\nNo deterministic fixes found — ${clearPhrase(rep.unchecked)}. Whether your skills actually help is a BEHAVIORAL question; measure it with ${measureHint(rep.dir)}.`;
  }
  const lines: string[] = [
    head,
    "",
    `${String(rep.recommendations.length)} deterministic fix(es) — free, no model. Apply these before measuring:`,
    "",
  ];
  for (const r of rep.recommendations) {
    const mark = r.confidence === "likely" ? "✗" : "⚠";
    lines.push(`${mark} [${ACTION_LABEL[r.action]}] ${r.surface}`);
    lines.push(`    why: ${r.rationale}  [${r.detector}]`);
    lines.push(`    →    ${r.fix}`);
  }
  lines.push(
    "",
    `Then measure the behavioral delta of what's left (does each skill earn its keep?) with ${measureHint(rep.dir)}.`,
  );
  return lines.join("\n");
}
