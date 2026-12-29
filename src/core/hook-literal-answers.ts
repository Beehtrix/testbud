/**
 * The JSON answers written out in a hook script, and the ones the harness
 * drops. For the audit, which reads a script and never runs it.
 *
 * It judges only an answer it can see whole AND see printed. One the script
 * builds, keeps in a variable or hands to another program may leave as something
 * else, so it is left alone. The list below is of ways to print, not of ways to
 * keep: a way nobody listed ends in silence, never in a working hook called
 * broken. Pure.
 */
import type { HookAnswerReader } from "./hook-answer-effect.js";
import { knownEffect, whyIgnored } from "./hook-answer-read.js";

type Json = Readonly<Record<string, unknown>>;

/** An answer longer than this is not one a person wrote out. */
const LONGEST = 2_000;

/** The most text beside an answer that says how it is printed. */
const LEAD = 200;

/** Where a JSON object may start: a brace before a key. */
const OPENS = /\{\s*"/g;

/** A way to print: what stands right before the answer, and right after it. */
interface Print {
  readonly before: RegExp;
  readonly after: RegExp;
}

/** The end of a shell command: not `|` to another program, not `>` elsewhere. */
const SHELL_END = /^["']? ?(?:$|[;}\n]|&(?!>)|\|\|)/;

/**
 * `before` meets the text with each run of blanks made one space and the
 * opening quote gone. A command inside `x=$(…)` is no match: it follows `(`.
 */
const PRINTS: readonly Print[] = [
  // echo '{…}', printf '%s\n' '{…}'
  {
    before: /(?:^|[;&|{]|[^(`] )(?:echo|printf)(?: -\w+| ["']%s(?:\\n)?["'])?$/,
    after: SHELL_END,
  },
  // cat <<EOF, with nothing after it on the line to take the output
  { before: /(?:^|[;&|{]|[^(`] )cat <<-? ?["']?\w+$/, after: SHELL_END },
  // print("{…}"), console.log(JSON.stringify({…}))
  {
    before:
      /(?:^|[^\w.])(?:print|console\.log|(?:process|sys)\.stdout\.write)\((?:json\.dumps\(|JSON\.stringify\()?$/,
    after: /^["'`]{0,3}\){1,2}(?:$|[;}\n])/,
  },
];

const oneSpaced = (text: string): string => text.replace(/\s+/g, " ");

/** Whether `script` prints what it writes from `start` to `end`, as it is. */
function isPrinted(script: string, start: number, end: number): boolean {
  const before = oneSpaced(script.slice(Math.max(0, start - LEAD), start))
    .trimEnd()
    .replace(/["'`]{1,3}$/, "")
    .trimEnd();
  // A line break written as `\n` ends what is printed, and adds nothing to it.
  const after = script.slice(end, end + LEAD).replace(/^\\n/, "");
  return PRINTS.some(
    (print) => print.before.test(before) && print.after.test(after),
  );
}

const isJson = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** `text` as a JSON object, or undefined. */
function objectIn(text: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isJson(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** One JSON object a script prints, as written. */
interface Literal {
  readonly text: string;
  readonly json: Json;
}

/** The object that starts at `start`: the shortest text from there that parses. */
function literalAt(script: string, start: number): readonly Literal[] {
  const window = script.slice(start, start + LONGEST);
  const text = [...window.matchAll(/\}/g)]
    .map((close) => window.slice(0, close.index + 1))
    .find((candidate) => objectIn(candidate) !== undefined);
  const json = text === undefined ? undefined : objectIn(text);
  return text === undefined || json === undefined ? [] : [{ text, json }];
}

/** Every JSON object `script` prints as it is written. */
const literalsIn = (script: string): readonly Literal[] =>
  [...script.matchAll(OPENS)].flatMap(({ index }) =>
    literalAt(script, index).filter(({ text }) =>
      isPrinted(script, index, index + text.length),
    ),
  );

const REFUSALS: readonly unknown[] = ["block", "deny", "ask"];

/** Whether the answer tries to hold the action on `event`, and not on another. */
function refusesOn(event: string, { json }: Literal): boolean {
  const part = isJson(json.hookSpecificOutput) ? json.hookSpecificOutput : {};
  const named = part.hookEventName;
  return (
    (named === undefined || named === event) &&
    [json.decision, part.permissionDecision].some((said) =>
      REFUSALS.includes(said),
    )
  );
}

/** An answer the harness drops: as the script writes it, and why. */
export interface DroppedAnswer {
  readonly text: string;
  readonly why: string;
}

/** What a script's written-out answers come to on `event`. */
export interface LiteralAnswers {
  /** The first refusal the harness drops, when it drops every one of them. */
  readonly dropped?: DroppedAnswer;
  /** The script without them, for whatever else it says. */
  readonly rest: string;
}

/**
 * Whether `event` comes before what it guards: a plain refusal stops it there.
 * After the action a refusal is feedback, and dropping one stops nothing less.
 */
export const holdsAction = (reads: HookAnswerReader, event: string): boolean =>
  reads({ event, exitCode: 2, stdout: "", stderr: "no" }).kind === "stopped";

/** Read the answers `script` writes out, as the harness would on `event`. */
export function literalAnswers(
  script: string,
  event: string,
  reads: HookAnswerReader,
): LiteralAnswers {
  const refusals = literalsIn(script).filter((l) => refusesOn(event, l));
  const read = refusals.map(({ text }) => ({
    text,
    why: whyIgnored(
      knownEffect(reads({ event, exitCode: 0, stdout: text, stderr: "" })),
    ),
  }));
  const [first] = read;
  const every = read.every(({ why }) => why !== undefined);
  return {
    ...(every &&
      first?.why !== undefined && {
        dropped: { text: first.text, why: first.why },
      }),
    rest: refusals.reduce((left, { text }) => left.replace(text, ""), script),
  };
}
