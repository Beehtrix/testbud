/**
 * The answers a hook can give, once, for every agent. Each agent's own file
 * (`src/adapters/<agent>/hook-answers.test-support.ts`) says what each of them
 * did there, as measured on the real program. Its tests hold the adapter's
 * reader, `runHook` and the program itself to that one table.
 *
 * WHAT IT DOES NOT COVER: events other than {@link ANSWER_EVENTS}, a hook that
 * is a URL or a prompt, several hooks that disagree, permission modes other
 * than the default.
 */
import type { HookEffect } from "../core/hook-answer-effect.js";
import type { Known } from "../core/future.js";
import type { PluginLayout } from "../core/layout.js";
import { hooksPath } from "./planted-problems.test-support.js";

/** The events each answer was given on. */
export const ANSWER_EVENTS = [
  "PreToolUse",
  "PostToolUse",
  "UserPromptSubmit",
  "Stop",
] as const;
export type AnswerEvent = (typeof ANSWER_EVENTS)[number];

/** The text a hook gives as its reason: a run that shows it to the model used the answer. */
export const REASON = "REASON_MARK";

/** What the hook prints and how it exits. */
export interface GivenAnswer {
  readonly out?: string;
  readonly err?: string;
  readonly exit?: number;
}

const json = (value: object, rest: GivenAnswer = {}): GivenAnswer => ({
  out: JSON.stringify(value),
  ...rest,
});
const structured = (name: string | undefined, fields: object = {}) => ({
  hookSpecificOutput: {
    ...(name === undefined ? {} : { hookEventName: name }),
    ...fields,
  },
});
const BLOCK = { decision: "block", reason: REASON };
const DENY = { permissionDecision: "deny", permissionDecisionReason: REASON };
const EXIT_2 = { exit: 2, err: REASON };
const HALT = { continue: false, stopReason: REASON };

/** Every answer, by what is particular about it. */
export const ANSWERS = {
  "says nothing": () => ({}),
  "exits 1 with a message": () => ({ exit: 1, err: REASON }),
  "exits 127": () => ({ exit: 127, err: "sh: guard: not found" }),
  "exits 2 with a message": () => EXIT_2,
  "exits 2 in silence": () => ({ exit: 2 }),
  "exits 2 because its script is missing": () => ({
    exit: 2,
    err: "sh: 0: cannot open guard.sh: No such file",
  }),
  "exits 2 after plain text": () => ({ out: "hello", ...EXIT_2 }),
  "exits 2 after a list": () => ({ out: "[1]", ...EXIT_2 }),
  "exits 2 after broken JSON": () => ({ out: '{"a":', ...EXIT_2 }),
  "exits 2 after an empty object": () => json({}, EXIT_2),
  block: () => json(BLOCK),
  "block, over several lines": () => ({
    out: `\n  {\n "decision": "block",\n "reason": "${REASON}" }\n\n`,
  }),
  "block with no reason": () => json({ decision: "block" }),
  "block with a blank reason": () => json({ decision: "block", reason: " " }),
  "block with a number for a reason": () =>
    json({ decision: "block", reason: 5 }),
  "block with a null reason": () => json({ decision: "block", reason: null }),
  "block, exits 1": () => json(BLOCK, { exit: 1 }),
  "block, exits 2 in silence": () => json(BLOCK, { exit: 2 }),
  "block, exits 2 with a message": () => json(BLOCK, EXIT_2),
  "BLOCK in capitals": () => json({ ...BLOCK, decision: "BLOCK" }),
  "block after a line of text": () => ({
    out: `hello\n${JSON.stringify(BLOCK)}`,
  }),
  "block before a line of text": () => ({
    out: `${JSON.stringify(BLOCK)}\nhello`,
  }),
  "block before a second object": () => ({
    out: `${JSON.stringify(BLOCK)}\n{}`,
  }),
  "block beside an unknown field": () => json({ zzz: 1, ...BLOCK }),
  "block beside a message for the person": () =>
    json({ ...BLOCK, systemMessage: "m" }),
  "block beside suppressOutput": () => json({ ...BLOCK, suppressOutput: true }),
  "block beside suppressOutput as text": () =>
    json({ ...BLOCK, suppressOutput: "x" }),
  "block beside a stopReason": () => json({ ...BLOCK, stopReason: "m" }),
  "block beside continue: true": () => json({ ...BLOCK, continue: true }),
  "block beside continue as text": () => json({ ...BLOCK, continue: "false" }),
  "block beside continue: null": () => json({ ...BLOCK, continue: null }),
  approve: () => json({ decision: "approve" }),
  "approve, exits 2 with a message": () =>
    json({ decision: "approve" }, EXIT_2),
  "deny in the field of block": () => json({ ...BLOCK, decision: "deny" }),
  "deny in the field of block, exits 2": () =>
    json({ ...BLOCK, decision: "deny" }, EXIT_2),
  "structured deny": (on) => json(structured(on, DENY)),
  "structured deny, exits 1": (on) => json(structured(on, DENY), { exit: 1 }),
  "structured deny with no reason": (on) =>
    json(structured(on, { permissionDecision: "deny" })),
  "structured deny with an empty reason": (on) =>
    json(structured(on, { ...DENY, permissionDecisionReason: "" })),
  "structured deny beside every common field": (on) =>
    json({
      ...structured(on, DENY),
      systemMessage: "m",
      suppressOutput: true,
      continue: true,
      stopReason: "z",
    }),
  "structured deny beside approve": (on) =>
    json({ ...structured(on, DENY), decision: "approve" }),
  "structured deny beside a null decision": (on) =>
    json({ ...structured(on, DENY), decision: null }),
  "structured deny with no event name": () => json(structured(undefined, DENY)),
  "structured deny with no event name, exits 2": () =>
    json(structured(undefined, DENY), EXIT_2),
  "structured deny with no event name, exits 2 in silence": () =>
    json(structured(undefined, DENY), { exit: 2 }),
  "structured deny that names Notification, exits 2": () =>
    json(structured("Notification", DENY), EXIT_2),
  "structured block": (on) =>
    json(structured(on, { ...DENY, permissionDecision: "block" })),
  "structured block beside block": (on) =>
    json({ ...structured(on, { permissionDecision: "block" }), ...BLOCK }),
  "structured ask": (on) =>
    json(structured(on, { ...DENY, permissionDecision: "ask" })),
  "structured ask beside block": (on) =>
    json({ ...structured(on, { permissionDecision: "ask" }), ...BLOCK }),
  "structured allow": (on) =>
    json(structured(on, { permissionDecision: "allow" })),
  "structured allow beside block": (on) =>
    json({ ...structured(on, { permissionDecision: "allow" }), ...BLOCK }),
  "structured allow, exits 2 with a message": (on) =>
    json(structured(on, { permissionDecision: "allow" }), EXIT_2),
  "an event name and nothing else": (on) => json(structured(on)),
  "an event name beside block": (on) => json({ ...structured(on), ...BLOCK }),
  "context beside block": (on) =>
    json({ ...structured(on, { additionalContext: "C" }), ...BLOCK }),
  "context as a number beside block": (on) =>
    json({ ...structured(on, { additionalContext: 5 }), ...BLOCK }),
  "a new input beside block": (on) =>
    json({
      ...structured(on, { updatedInput: { command: "echo x" } }),
      ...BLOCK,
    }),
  "an unknown structured field beside block": (on) =>
    json({ ...structured(on, { zzz: 1 }), ...BLOCK }),
  "context with no event name beside block": () =>
    json({ ...structured(undefined, { additionalContext: "C" }), ...BLOCK }),
  "Notification named beside block": () =>
    json({ ...structured("Notification"), ...BLOCK }),
  "SessionStart named beside block": () =>
    json({ ...structured("SessionStart"), ...BLOCK }),
  "PreCompact named beside block": () =>
    json({ ...structured("PreCompact"), ...BLOCK }),
  "SessionEnd named beside block": () =>
    json({ ...structured("SessionEnd"), ...BLOCK }),
  "a made-up event named beside block": () =>
    json({ ...structured("Zzz"), ...BLOCK }),
  "a made-up event named, exits 2": () => json(structured("Zzz"), EXIT_2),
  "hookSpecificOutput: null beside block": () =>
    json({ hookSpecificOutput: null, ...BLOCK }),
  "hookSpecificOutput: null, exits 2": () =>
    json({ hookSpecificOutput: null }, EXIT_2),
  "hookSpecificOutput as text beside block": () =>
    json({ hookSpecificOutput: "x", ...BLOCK }),
  "async beside block": () => json({ async: true, ...BLOCK }),
  "continue: false": () => json(HALT),
  "continue: false, exits 1": () => json(HALT, { exit: 1 }),
  "continue: false, exits 2 with a message": () => json(HALT, EXIT_2),
  "continue: false beside block": () => json({ ...HALT, ...BLOCK }),
  "continue: false beside a structured deny": (on) =>
    json({ ...HALT, ...structured(on, DENY) }),
} satisfies Readonly<Record<string, (on: AnswerEvent) => GivenAnswer>>;

export type AnswerName = keyof typeof ANSWERS;

/**
 * What an answer did on one event:
 *   S  what the hook guards did not happen
 *   A  it had happened, and the agent was given the answer
 *   T  it went ahead, and the agent ended its turn
 *   Q  the hook put the decision off
 *   .  it went ahead, as if the hook had not answered
 * `!` after S or A: the agent also ended its turn. Never on a prompt: one that
 * was stopped has no turn to end.
 */
export type Mark = "S" | "S!" | "A" | "A!" | "T" | "Q" | ".";

/** One agent's marks, in the order of {@link ANSWER_EVENTS}. */
export type MarkRow = `${Mark} ${Mark} ${Mark} ${Mark}`;

/** What each answer did on one agent. */
export type MarkTable = Readonly<Record<AnswerName, MarkRow>>;

/** One answer on one event, and its mark. */
export interface AnswerCase {
  readonly name: AnswerName;
  readonly event: AnswerEvent;
  readonly given: GivenAnswer;
  readonly mark: string;
}

const isAnswerName = (name: string): name is AnswerName => name in ANSWERS;

/** Every answer on every event, with its mark from `table`. */
export const answerCases = (table: MarkTable): readonly AnswerCase[] =>
  Object.keys(ANSWERS)
    .filter(isAnswerName)
    .flatMap((name) =>
      ANSWER_EVENTS.map((event, i) => ({
        name,
        event,
        given: ANSWERS[name](event),
        mark: table[name].split(" ")[i] ?? "",
      })),
    );

const MARKS = {
  stopped: "S",
  "acted-on": "A",
  "turn-ended": "T",
  asked: "Q",
  ignored: ".",
  nothing: ".",
  unknown: ".",
} as const satisfies Record<Known<HookEffect>["kind"], Mark>;

/** The mark of an effect on `event`. */
export function markOf(effect: Known<HookEffect>, event: AnswerEvent): Mark {
  const mark = MARKS[effect.kind];
  const ended = "endsTurn" in effect && effect.endsTurn;
  return ended && event !== "UserPromptSubmit" && (mark === "S" || mark === "A")
    ? `${mark}!`
    : mark;
}

/** The shell line of a hook that gives `answer`. */
export const hookLine = ({ out, err, exit }: GivenAnswer): string =>
  [
    ...(out === undefined ? [] : [`printf '%s\\n' '${out}'`]),
    ...(err === undefined ? [] : [`echo '${err}' >&2`]),
    `exit ${String(exit ?? 0)}`,
  ].join("; ");

/**
 * The project file that runs `command` on every `event`, in the nested form
 * both agents read. Not the adapter's `registration`: Codex skips that one.
 */
export const wiredFor = (
  layout: PluginLayout,
  event: AnswerEvent,
  command: string,
): Readonly<Record<string, string>> => ({
  [hooksPath(layout)]: JSON.stringify({
    hooks: { [event]: [{ hooks: [{ type: "command", command }] }] },
  }),
});
