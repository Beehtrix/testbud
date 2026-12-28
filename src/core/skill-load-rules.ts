/**
 * The words an adapter says in `HarnessDialect.experimental_skillLoad`; what is
 * done with them is `skill-load.ts`.
 */

/**
 * Whether the model is offered the skill, or never hears of it.
 *
 * @beta
 */
export type SkillLoad = "listed" | "left-out";

/**
 * What may be wrong with a skill's file, as far as harnesses treat it
 * differently.
 *
 * - `no-header`: no `---` header.
 * - `no-description`: a header with no `description`, or nothing after it.
 * - `empty-description`: `""`.
 * - `blank-description`: one of spaces only.
 * - `non-text-description`: a number, a date, `true`.
 *
 * @beta
 */
export type SkillGap =
  | "no-header"
  | "no-description"
  | "empty-description"
  | "blank-description"
  | "non-text-description";

/**
 * What a harness does with a skill that has a gap, with the program it was
 * measured on.
 *
 * @beta
 */
export interface SkillLoadRules {
  /** A gap left out here was not measured, and nothing is claimed of it. */
  readonly byGap: Readonly<Partial<Record<SkillGap, SkillLoad>>>;
  /** e.g. `"codex debug prompt-input, codex-cli 0.180.0, 2026-12-28"`. */
  readonly capturedFrom: string;
}
