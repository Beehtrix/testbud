/**
 * The hook matchers that look right and select nothing (testbud#1540): a
 * permission rule written as a matcher (`Bash(git commit*)`), and a matcher or
 * an arm of one that needs a character no tool name holds (`Edit, Write` on a
 * harness that reads it as a regex). `./matcher-language.ts` decides what a
 * matcher can match; this file says it, and proposes the matcher that was meant.
 *
 * SILENT WITHOUT FACTS. A dialect with no `toolNames` gets no finding here, and
 * `Bash(git*)` gets none either: it matches `Bashgi`, which a tool could be
 * called, so nothing short of the harness's live tool list could call it dead.
 *
 * Pure; the harness facts come from the dialect.
 */
import * as Option from "effect/Option";
import { unique } from "remeda";
import type { HarnessDialect } from "./dialect.js";
import {
  compileHere,
  intendedArms,
  namesListed,
  readMatcher,
  type MatcherReading,
} from "./matcher-language.js";
import type { HookToolNames } from "./matcher-facts.js";
import { REGEX_META } from "./mcp-matcher.js";
import { closestTool } from "./tool-contract.js";
import { suggest, vocabularyFromLists } from "./vocabulary.js";

/** A matcher that selects nothing, in whole or in one arm. */
export interface UnmatchableFinding {
  readonly matcher: string;
  readonly kind: "permission-syntax" | "no-tool-name";
  /** The matcher that was meant, when every arm's meaning is known. */
  readonly suggestion?: string;
  readonly message: string;
}

/** An arm of a matcher, judged. */
type JudgedArm =
  | { readonly kind: "fine"; readonly text: string }
  /** `Tool(rule)`, selecting no call of `tool`; `impossible` when no tool at all. */
  | {
      readonly kind: "rule";
      readonly text: string;
      readonly tool: string;
      readonly rule: string;
      readonly impossible: boolean;
    }
  | { readonly kind: "unmatchable"; readonly text: string };

type BadArm = Exclude<JudgedArm, { kind: "fine" }>;

// ─── the built-in tools as a hook sees them ──────────────────────────────────

const factsOf = (dialect: HarnessDialect): HookToolNames | undefined =>
  dialect.experimental_hookMatcherSubjects?.toolNames;

const builtinOf = (dialect: HarnessDialect): readonly string[] =>
  factsOf(dialect)?.builtin ?? dialect.builtinAgentTools;

/** The closest built-in tool a hook can be asked for, for a "did you mean". */
export function closestHookTool(
  name: string,
  dialect: HarnessDialect,
): string | null {
  const builtin = factsOf(dialect)?.builtin;
  return builtin === undefined
    ? closestTool(name, dialect)
    : suggest(vocabularyFromLists("hook tool", dialect.name, builtin), name);
}

/** The names a matcher without regex syntax is compared with: a list's, or itself. */
export function namesOf(
  matcher: string,
  dialect: HarnessDialect,
): readonly string[] {
  const facts = factsOf(dialect);
  const listed = facts === undefined ? null : namesListed(matcher, facts);
  return listed ?? [matcher];
}

/**
 * Whether a name selects a built-in tool: whole, or as a part of its name where
 * every matcher is an unanchored regex.
 */
export function selectsBuiltin(name: string, dialect: HarnessDialect): boolean {
  const partial = factsOf(dialect)?.nameList === null;
  return builtinOf(dialect).some((tool) =>
    partial ? tool.includes(name) : tool === name,
  );
}

// ─── judging an arm ──────────────────────────────────────────────────────────

/** `Tool(rule)` with a built-in tool's name, taken apart. */
function ruleShape(
  arm: string,
  builtin: readonly string[],
): { readonly tool: string; readonly rule: string } | null {
  const text = arm.trim().replace(/^\^/, "").replace(/\$$/, "");
  const open = text.indexOf("(");
  const tool = text.slice(0, Math.max(open, 0));
  return text.endsWith(")") && builtin.includes(tool)
    ? { tool, rule: text.slice(open + 1, -1) }
    : null;
}

/** The characters of `text` that no tool name holds and no regex reads as syntax. */
const outsiders = (text: string, chars: string): readonly string[] =>
  unique(
    Array.from(text).filter((c) => !chars.includes(c) && !REGEX_META.test(c)),
  );

/**
 * Whether the arm, as the pattern it is, may select one of `names`. An arm
 * this Node cannot compile may: Node 22 refuses `(?i:x)`, which Claude Code
 * runs, so a failure here says nothing about the harness.
 */
const maySelect = (arm: string, names: readonly string[]): boolean =>
  Option.match(compileHere(arm.replaceAll("**", "*?")), {
    onNone: () => true,
    onSome: (re) => names.some((name) => re.test(name)),
  });

interface Names {
  readonly chars: string;
  readonly builtin: readonly string[];
}

/**
 * Whether `Tool(rule)` can only be a permission rule: the rule holds a
 * character that is neither in a tool name nor regex syntax, and the arm
 * selects no built-in tool. Without the first, `Bash(git*)` could name a tool
 * `Bashgit`; the second is proven by the arm's language, or by trying it.
 */
const mustBeRule = (
  {
    text,
    rule,
    impossible,
  }: Omit<Extract<JudgedArm, { kind: "rule" }>, "kind">,
  { chars, builtin }: Names,
) =>
  outsiders(rule, chars).length > 0 &&
  (impossible || !maySelect(text, builtin));

/** Judge one arm; `impossible` is what its language says. */
function judgeArm(text: string, impossible: boolean, names: Names): JudgedArm {
  const shape = ruleShape(text, names.builtin);
  if (shape !== null && mustBeRule({ text, impossible, ...shape }, names))
    return { kind: "rule", text, impossible, ...shape };
  return { kind: impossible ? "unmatchable" : "fine", text };
}

/** Judge an arm of a matcher that does not compile: it selects nothing, so any rule in it is one. */
function judgeBrokenArm(text: string, { builtin }: Names): JudgedArm {
  const shape = ruleShape(text, builtin);
  return shape === null || shape.rule === ""
    ? { kind: "fine", text }
    : { kind: "rule", text, impossible: true, ...shape };
}

/** Every arm of the matcher, judged; a matcher that does not compile has only rules to find. */
function judgedArms(
  matcher: string,
  reading: MatcherReading,
  at: Names,
): readonly JudgedArm[] {
  switch (reading.kind) {
    case "arms":
      return reading.arms.map(({ text, verdict }) =>
        judgeArm(text, verdict === "impossible", at),
      );
    case "malformed":
      return intendedArms(matcher).map((text) => judgeBrokenArm(text, at));
    case "unread":
      return [];
  }
}

// ─── saying it ───────────────────────────────────────────────────────────────

/** What an arm was meant to be, as arms; null when that is not known. */
function meantBy(
  arm: JudgedArm,
  { chars, builtin }: Names,
): readonly string[] | null {
  switch (arm.kind) {
    case "fine":
      return [arm.text];
    case "rule":
      return [arm.tool];
    case "unmatchable": {
      const words = Array.from(arm.text)
        .map((c) => (chars.includes(c) ? c : " "))
        .join("")
        .split(" ")
        .filter((word) => word !== "");
      return words.length > 0 && words.every((w) => builtin.includes(w))
        ? words
        : null;
    }
  }
}

/** The whole matcher as it was meant, when every arm's meaning is known. */
function meantMatcher(arms: readonly JudgedArm[], at: Names): string | null {
  const meant = arms.map((arm) => meantBy(arm, at));
  return meant.every((m) => m !== null) ? unique(meant.flat()).join("|") : null;
}

const spelled = (c: string): string => (c === " " ? "a space" : `"${c}"`);

/** Why the arm selects nothing. */
function reasonOf(arm: BadArm, chars: string): string {
  if (arm.kind === "rule")
    return `is a permission rule, and a matcher sees only the tool's name, so it selects no ${arm.tool} call`;
  const held = outsiders(arm.text, chars).map(spelled).join(" or ");
  return held === ""
    ? "can match no tool"
    : `can match no tool: no tool name holds ${held}`;
}

/** Where the rule goes instead, once the matcher names the tool. */
function ruleAdvice(arm: BadArm, ruleField: string | undefined): string {
  if (arm.kind !== "rule") return "";
  return ruleField === undefined
    ? " Check the rest inside the hook."
    : ` Put the rule in the hook's \`${ruleField}\` field: \`"${ruleField}": "${arm.tool}(${arm.rule})"\`.`;
}

const selectsNothing = (arm: JudgedArm): boolean =>
  arm.kind === "unmatchable" || (arm.kind === "rule" && arm.impossible);

/**
 * What becomes of the hook, said only as far as it is proven: `Bash(git:*)`
 * selects no Bash call, and would still select a tool named `Bashgit`.
 */
function effectOf(arms: readonly JudgedArm[], reading: MatcherReading): string {
  if (reading.kind === "malformed" || arms.every(selectsNothing))
    return " The hook never fires.";
  return arms.length > 1 ? " The hook fires only on the rest." : "";
}

/** The whole message: what is wrong, what it does, what was meant. */
function messageOf(
  matcher: string,
  { arms, bad, suggestion, effect }: Judged,
  facts: HookToolNames,
): string {
  const subject =
    arms.length === 1
      ? `Hook matcher "${matcher}"`
      : `"${bad.text}" in hook matcher "${matcher}"`;
  const meant = suggestion === null ? "" : ` Did you mean "${suggestion}"?`;
  return `${subject} ${reasonOf(bad, facts.chars)}.${effect}${meant}${ruleAdvice(bad, facts.ruleField)}`;
}

/** A matcher with an arm that selects nothing. */
interface Judged {
  readonly arms: readonly JudgedArm[];
  readonly bad: BadArm;
  readonly suggestion: string | null;
  readonly effect: string;
}

function judge(
  matcher: string,
  facts: HookToolNames,
  builtin: readonly string[],
): Judged | null {
  const names = { chars: facts.chars, builtin };
  const reading = readMatcher(matcher, facts);
  const arms = judgedArms(matcher, reading, names);
  const bad = arms.find((arm): arm is BadArm => arm.kind !== "fine");
  return bad === undefined
    ? null
    : {
        arms,
        bad,
        suggestion: meantMatcher(arms, names),
        effect: effectOf(arms, reading),
      };
}

/** The finding for a matcher, or an arm of it, that selects no tool; null when none. */
export function unmatchableFinding(
  matcher: string,
  dialect: HarnessDialect,
): UnmatchableFinding | null {
  const facts = factsOf(dialect);
  if (facts === undefined) return null;
  const judged = judge(matcher, facts, builtinOf(dialect));
  if (judged === null) return null;
  const { bad, suggestion } = judged;
  return {
    matcher,
    kind: bad.kind === "rule" ? "permission-syntax" : "no-tool-name",
    ...(suggestion === null ? {} : { suggestion }),
    message: messageOf(matcher, judged, facts),
  };
}
