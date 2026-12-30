/**
 * THE PRICE PORT: what one class of finding costs the grade. Core declares the
 * shape; the one table is outer-layer data (`src/rules/prices.ts`) that the
 * composition roots hand in with the rules, so core and the scorers never name
 * a price. A rule says which prices its findings may carry (`RuleSpec.prices`),
 * and a finding carries one or none; nothing else can cost a point.
 */

/** The four rings the grade is the sum of. */
export type GradedRingKey =
  | "Truthfulness"
  | "Triggering"
  | "Structure"
  | "Safety";

/**
 * Why the price is believed. There is no "not measured yet": a finding nobody
 * has shown to be true costs nothing (`UNSURE` in `./weight-by-kind.ts`), so a
 * price without evidence does not compile.
 */
export type PriceEvidence =
  /** The agent's own program was run on the mistake; `because` says what it did. */
  | { readonly known: "fact"; readonly because: string }
  /** A measured share of true findings on a labelled sample. */
  | {
      readonly known: "rate";
      readonly precision: number;
      readonly sample: string;
    };

/** What one class of finding costs, and the words a report says for it. */
export interface Price {
  readonly ring: GradedRingKey;
  /** The points one mistake costs. */
  readonly points: number;
  /**
   * The whole class's cost where it is not linear: a function of how many
   * findings there are and how many units the rule assessed, never of the scan.
   */
  readonly total?: (found: number, assessed: number) => number;
  /**
   * The finding means a surface is definitively DEAD (it will silently not
   * run, not resolve, or not register), so the headline stays below healthy
   * and the ring is marked. Set on purpose: it caps the grade of every
   * consumer, so it belongs only to a decidable check whose finding is a
   * breakage, not an exposure or a heuristic.
   */
  readonly caps: boolean;
  /**
   * How repeats count. `each`: every finding is one mistake. `per-mistake`:
   * findings with one `Finding.mistake` are one, so a wrong tool name copied
   * into 80 agents is 80 findings and one mistake (#1100).
   */
  readonly repeats: "each" | "per-mistake";
  /** The row's words after its count; `(s)` agrees with the count. */
  readonly label: string;
  /** A shorter `label` for a one-line headline; `explain` then says the rest. */
  readonly short?: string;
  readonly explain?: string;
  /** The few words the first screen's ring row says after the count. */
  readonly row: { readonly one: string; readonly many: string };
  /**
   * The kind of named reference the check resolves, as the plural noun the
   * Integrity all-clear prints; `null` for a check that resolves none.
   */
  readonly resolves: string | null;
  /** How we know the finding is worth its points. */
  readonly evidence: PriceEvidence;
}

/** The price table as core reads it; its key order breaks ties between rows. */
export type PriceTable = Readonly<Record<string, Price>>;

/**
 * CAP on what ONE class may cost, however many copies it has (#1100). Without it
 * the score is linear in the count, so one repeated root cause floors a repo: 80
 * subagents listing the same retired tool charged 80 × 8 = −640 and read as
 * Structure 0, the same verdict as a harness where nothing works. Per class,
 * never global: two independent breakages still add up.
 */
export const CLASS_MAX = 30;

/** What `found` mistakes of one price cost, out of `assessed` units. */
export type ClassCost = (
  price: string,
  found: number,
  assessed: number,
) => number;

/** {@link ClassCost} of a table. THE one cost: the grade and the rules read it. */
export const classCostOf =
  (prices: PriceTable): ClassCost =>
  (id, found, assessed) => {
    if (found === 0 || !(id in prices)) return 0;
    const price = prices[id];
    const all = price.total?.(found, assessed) ?? found * price.points;
    return Math.min(all, CLASS_MAX);
  };
