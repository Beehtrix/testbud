/**
 * Where a "Fix first" slot comes from, and what that lets it name besides its
 * words: the file and line of its finding, and the rule that found it. Both come
 * from the finding itself, never from a layout's guess or a row's name. A note
 * is words alone and names neither.
 *
 * Pure: a finding in, a slot body out.
 */
import type { Brief } from "./audit-fix-brief.js";
import type { AnyFinding } from "./core/rule.js";
import type { PricedFinding } from "./score-core.js";

/** The file to fix, and the line when it is known. */
export type SlotPlace = Pick<AnyFinding, "path" | "line">;

/** What a slot was read from, and so what it can name besides its words. */
export type SlotSource =
  /** Words alone: a note. */
  | { readonly kind: "words" }
  /** A finding: where to fix it, or null for a group of units, and its rule. */
  | {
      readonly kind: "finding";
      readonly at: SlotPlace | null;
      readonly rule: string;
    };

/**
 * What a slot says: the problem, the edit when one is known, the units it
 * names, the `brief` the first screen prints: the same fix in plain words, or
 * the same text when there is nothing shorter, and where it comes from.
 */
export interface SlotBody {
  readonly problem: string;
  readonly edit: string | null;
  readonly names: readonly string[];
  readonly brief: Brief;
  readonly source: SlotSource;
}

/** What it is about, unless the sentence already says so. */
const unsaid = (text: string, { subject }: AnyFinding): readonly string[] =>
  text.includes(subject) ? [] : [subject];

/** One finding as a slot: its own words, its file and its rule. */
export function findingBody({ rule, finding: f }: PricedFinding): SlotBody {
  const problem = f.fix?.cause ?? f.message;
  const said = {
    problem,
    edit: f.fix?.edit ?? null,
    names: unsaid(problem, f),
  };
  return {
    ...said,
    brief: f.brief === undefined ? said : { ...f.brief, names: [] },
    source: { kind: "finding", at: { path: f.path, line: f.line }, rule },
  };
}
