/**
 * What each kind of a rule's finding weighs, decided once per kind: a price for
 * the grade, or no price and a ceiling for `lint`. One value holds both, so
 * `audit` cannot say "costs nothing" of what fails a build.
 */

/** Broken for certain: it costs points, and `lint` keeps the rule's severity. */
interface Certain<P extends string> {
  readonly price: P;
  readonly ceiling?: never;
}

/** It works, or nobody knows that it does not. */
interface Unsure {
  readonly price?: never;
  readonly advisory: true;
  readonly ceiling: "warn";
}

/** The part of a finding that says what it weighs. */
export type Weight<P extends string> = Certain<P> | Unsure;

/** A new kind does not compile until somebody decides what it weighs. */
export type WeightByKind<Kind extends string, P extends string> = {
  readonly [K in Kind]: Weight<P>;
};

/** Shown with `⚠`: no points, and at most a warning in `lint`. */
export const UNSURE: Unsure = { advisory: true, ceiling: "warn" };
