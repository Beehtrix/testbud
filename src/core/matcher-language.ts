/**
 * Whether a hook matcher can match ANY tool name, decided on the matcher's own
 * syntax tree (testbud#1540). `Bash(git commit*)` reads as "Bash running git
 * commit" and is a regex that needs a space, which no tool name holds, so the
 * hook is registered and never runs.
 *
 * THE QUESTION IS ONE-SIDED ON PURPOSE. An arm is `impossible` when every
 * string it matches must hold a character no tool name can hold. That is exact
 * in the direction that accuses: such an arm selects nothing, on any tool list,
 * whether the harness anchors the matcher or not (an anchor only shrinks what
 * it matches, so anchors are ignored). `possible` claims nothing.
 *
 * THE DIALECT MATTERS. Rust's regex crate reads some JavaScript-looking text
 * another way: `Bash\>` ends at a word boundary there and needs a literal `>`
 * here, and `h/**` repeats a repetition where JavaScript refuses it. All of
 * these fired on codex-cli 0.153.0, 2026-12-27. So a matcher for a Rust harness
 * is judged only where both dialects read it the same, and is `unread` outside
 * that subset.
 *
 * Pure. The facts about one harness come from its dialect ({@link HookToolNames}).
 */
import { RegExpParser, type AST } from "@eslint-community/regexpp";
import * as Option from "effect/Option";
import type { HookToolNames } from "./matcher-facts.js";

/** What the reading needs to know about the harness. */
type MatcherSyntax = Pick<
  HookToolNames,
  "chars" | "nameList" | "regex" | "trimsMatcher"
>;

/** One alternative of a matcher, and whether any tool name can match it. */
export interface MatcherArm {
  readonly text: string;
  readonly verdict: "possible" | "impossible";
  /** Letters every name it matches holds, in this order: `Bash(git:*)` → `Bashgit`. */
  readonly needs: string;
}

/** A matcher as its harness reads it. */
export type MatcherReading =
  | { readonly kind: "arms"; readonly arms: readonly MatcherArm[] }
  /** The harness cannot compile it. */
  | { readonly kind: "malformed" }
  /** Syntax this module does not read in the harness's dialect: no verdict. */
  | { readonly kind: "unread" };

/** Where Rust and JavaScript part: escapes, classes, counts, flags, and a repetition repeated in any way but `**`. */
const RUST_OWN_SYNTAX = /[\\[{]|\(\?|[+?][*+]|\*\+|\*\*[*+?]/;

/**
 * `h/**` in JavaScript's spelling. Rust repeats the repetition, which matches
 * what one star does, and so does a lazy star, which keeps every offset.
 */
const withSingleStars = (source: string): string =>
  source.replaceAll("**", "*?");

/** The names a matcher lists where its harness reads it as a list, or null when it is a pattern. */
export function namesListed(
  matcher: string,
  { chars, nameList }: MatcherSyntax,
): readonly string[] | null {
  if (nameList === null) return null;
  const { separators, ignoresSpaces } = nameList;
  const plain = [...separators, ...(ignoresSpaces ? [" "] : [])];
  if (!Array.from(matcher).every((c) => chars.includes(c) || plain.includes(c)))
    return null;
  return separators
    .reduce<readonly string[]>(
      (names, sep) => names.flatMap((n) => n.split(sep)),
      [matcher],
    )
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

/**
 * The regex's tree, or none when its dialect refuses it. ES2025, not the RegExp
 * of the Node testbud runs on: Claude Code compiles `(?i:bash)`, which Node 22
 * refuses.
 */
const parsePattern = Option.liftThrowable(
  (source: string): Readonly<AST.Pattern> =>
    new RegExpParser({ ecmaVersion: 2025 }).parsePattern(source),
);

/**
 * A matcher as a RegExp to TRY on names, or none when this Node cannot compile
 * it. None says nothing about the harness: ask {@link isMalformed} that.
 */
export const compileHere = Option.liftThrowable(
  (source: string) => new RegExp(source),
);

/** Whether a tool name can hold this code point. */
type InName = (codePoint: number) => boolean;

/** Whether one member of `[...]` matches no character of a tool name. */
function memberIsOutside(
  member: Readonly<AST.CharacterClassElement>,
  inName: InName,
): boolean {
  switch (member.type) {
    case "Character":
      return !inName(member.value);
    case "CharacterSet":
      return isWhitespace(member);
    default:
      // A range, a nested class: may hold a name's character, so no claim.
      return false;
  }
}

const isWhitespace = (set: Readonly<AST.CharacterSet>): boolean =>
  set.kind === "space" && !set.negate;

/** Whether every match of a `[...]` is a character no tool name can hold. */
const classIsOutside = (
  { negate, elements }: Readonly<AST.CharacterClass>,
  inName: InName,
): boolean =>
  !negate &&
  elements.length > 0 &&
  elements.every((m) => memberIsOutside(m, inName));

/** Whether everything one element matches holds a character no tool name can. */
function elementIsOutside(
  node: Readonly<AST.Element>,
  inName: InName,
): boolean {
  switch (node.type) {
    case "Group":
    case "CapturingGroup":
      return allOutside(node.alternatives, inName);
    case "Quantifier":
      return node.min > 0 && elementIsOutside(node.element, inName);
    case "Character":
      return !inName(node.value);
    case "CharacterSet":
      return isWhitespace(node);
    case "CharacterClass":
      return classIsOutside(node, inName);
    default:
      // An anchor or a look-around only shrinks what the rest matches, and a
      // back-reference repeats what is judged where it stands.
      return false;
  }
}

const armIsOutside = (
  arm: Readonly<AST.Alternative>,
  inName: InName,
): boolean => arm.elements.some((e) => elementIsOutside(e, inName));

const allOutside = (
  arms: readonly Readonly<AST.Alternative>[],
  inName: InName,
): boolean => arms.every((arm) => armIsOutside(arm, inName));

/**
 * The characters every match of an arm holds, in order. What is optional, has
 * alternatives or is not a plain character adds nothing, so the answer can only
 * be too short, never wrong, whatever else the regex uses.
 */
function neededBy(arm: Readonly<AST.Alternative>): string {
  return arm.elements.map(neededByElement).join("");
}

function neededByElement(node: Readonly<AST.Element>): string {
  switch (node.type) {
    case "Character":
      return String.fromCodePoint(node.value);
    case "Quantifier":
      return node.min > 0 ? neededByElement(node.element) : "";
    case "Group":
    case "CapturingGroup":
      return node.alternatives.length === 1
        ? node.alternatives.map(neededBy).join("")
        : "";
    default:
      return "";
  }
}

/**
 * Whether an arm that needs `needs` may match inside `name`: its letters are
 * there in that order. Case is ignored, since a regex may ignore it too.
 */
export function mayMatch(needs: string, name: string): boolean {
  const rest = Array.from(needs.toLowerCase());
  const left = Array.from(name.toLowerCase()).reduce(
    (at, c) => (rest[at] === c ? at + 1 : at),
    0,
  );
  return left === rest.length;
}

const verdictOf = (impossible: boolean): MatcherArm["verdict"] =>
  impossible ? "impossible" : "possible";

/**
 * The regex a matcher is, in the JavaScript spelling of the same language;
 * null when it uses Rust syntax this module does not read.
 */
function sourceOf(
  matcher: string,
  regex: HookToolNames["regex"],
): string | null {
  if (regex === "javascript") return matcher;
  return RUST_OWN_SYNTAX.test(matcher) ? null : withSingleStars(matcher);
}

/** The arms of a matcher that is compiled as a regex. */
function readPattern(matcher: string, syntax: MatcherSyntax): MatcherReading {
  const source = sourceOf(matcher, syntax.regex);
  if (source === null) return { kind: "unread" };
  const inName: InName = (cp) =>
    syntax.chars.includes(String.fromCodePoint(cp));
  return Option.match(parsePattern(source), {
    onNone: (): MatcherReading => ({ kind: "malformed" }),
    onSome: ({ alternatives }) => ({
      kind: "arms",
      arms: alternatives.map((arm) => ({
        text: matcher.slice(arm.start, arm.end),
        verdict: verdictOf(armIsOutside(arm, inName)),
        needs: neededBy(arm),
      })),
    }),
  });
}

/** Read a matcher the way its harness does: a list of names, or a regex. */
export function readMatcher(
  written: string,
  syntax: MatcherSyntax,
): MatcherReading {
  const matcher = syntax.trimsMatcher ? written.trim() : written;
  const names = namesListed(matcher, syntax);
  if (names === null) return readPattern(matcher, syntax);
  return {
    kind: "arms",
    arms: names.map((text) => ({
      text,
      verdict: verdictOf(
        Array.from(text).some((c) => !syntax.chars.includes(c)),
      ),
      needs: text,
    })),
  };
}

/**
 * The alternatives a matcher was MEANT to have, for advice only: `src/**` stops
 * a JavaScript regex from compiling, and its author still wrote arms.
 */
export function intendedArms(matcher: string): readonly string[] {
  return Option.match(parsePattern(withSingleStars(matcher)), {
    onNone: () => [matcher],
    onSome: ({ alternatives }) =>
      alternatives.map((arm) => matcher.slice(arm.start, arm.end)),
  });
}

/** Whether the harness's regex engine refuses the matcher; false when unread. */
export function isMalformed(
  matcher: string,
  regex: HookToolNames["regex"],
): boolean {
  const source = sourceOf(matcher, regex);
  return source !== null && Option.isNone(parsePattern(source));
}
