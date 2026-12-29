/**
 * What Claude Code does with a hook's answer: its `HookAnswerReader`.
 *
 * SOURCE. Read from the checks in 2.1.187's own program, then measured on
 * 2.1.187 and 2.1.358: every row of `hook-answers.test-support.ts`, which the
 * tests hold this function and the installed program to. Where the two versions
 * act differently this says what the newer one does, and `note` names the older.
 *
 * The rule that surprises: one wrong word drops the WHOLE answer, a correct
 * part of it included. `{"decision":"deny"}` stops nothing, and neither does a
 * `permissionDecision: "deny"` with no `hookEventName`.
 *
 * Plain code, no schema library: a compiled hook loads the protocol that holds
 * this function, on every tool call.
 */
// TODO(#1676): not ideal. A recording is right only for the versions it was made
// on; `runHook` should ask the installed agent and keep this as the fallback.
import type {
  HookAnswer,
  HookAnswerReader,
  HookEffect,
} from "../../entries/harness/kit.js";

type Json = Readonly<Record<string, unknown>>;

const isJson = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What a field takes, in the words of an error message. */
interface Takes {
  readonly wants: string;
  readonly ok: (value: unknown) => boolean;
}
type Shape = Readonly<Record<string, Takes>>;

const TEXT: Takes = { wants: "text", ok: (v) => typeof v === "string" };
const TRUTH: Takes = {
  wants: "true or false",
  ok: (v) => typeof v === "boolean",
};
const OBJECT: Takes = { wants: "an object", ok: isJson };
const oneOf = (...words: readonly string[]): Takes => ({
  wants: `one of ${words.map((w) => JSON.stringify(w)).join(", ")}`,
  ok: (v) => typeof v === "string" && words.includes(v),
});

/** The fields of the answer that are checked. Any other field is let through. */
const ANSWER: Shape = {
  continue: TRUTH,
  suppressOutput: TRUTH,
  stopReason: TEXT,
  reason: TEXT,
  systemMessage: TEXT,
  decision: oneOf("approve", "block"),
  hookSpecificOutput: OBJECT,
};

/** The fields of `hookSpecificOutput`, on the events measured. */
const STRUCTURED: Readonly<Record<string, Shape>> = {
  PreToolUse: {
    permissionDecision: oneOf("allow", "deny", "ask", "defer"),
    permissionDecisionReason: TEXT,
    updatedInput: OBJECT,
    additionalContext: TEXT,
  },
  PostToolUse: { additionalContext: TEXT },
  UserPromptSubmit: { additionalContext: TEXT },
  Stop: { additionalContext: TEXT },
};

/** The names `hookEventName` takes. `PreCompact` and `SessionEnd` are not among them. */
const NAMED = new Set([
  ...Object.keys(STRUCTURED),
  "CwdChanged",
  "Elicitation",
  "ElicitationResult",
  "FileChanged",
  "MessageDisplay",
  "Notification",
  "PermissionDenied",
  "PermissionRequest",
  "PostToolBatch",
  "PostToolUseFailure",
  "SessionStart",
  "Setup",
  "SubagentStart",
  "SubagentStop",
  "UserPromptExpansion",
  "WorktreeCreate",
]);

/** The first field of `json` that `shape` does not take, as a sentence. */
function wrongField(json: Json, shape: Shape): string | undefined {
  const wrong = Object.entries(shape).find(
    ([name, { ok }]) => json[name] !== undefined && !ok(json[name]),
  );
  if (wrong === undefined) return undefined;
  const [name, { wants }] = wrong;
  return `"${name}" is ${JSON.stringify(json[name])}, and it takes ${wants}`;
}

/** What is wrong with a `hookSpecificOutput`, when something is. */
function wrongStructured(part: Json, event: string): string | undefined {
  const name = part.hookEventName;
  if (name === undefined)
    return `"hookSpecificOutput" has no "hookEventName": add "hookEventName": "${event}"`;
  if (typeof name !== "string" || !NAMED.has(name))
    return `"hookEventName" is ${JSON.stringify(name)}, and it takes "${event}"`;
  return name === event ? wrongField(part, STRUCTURED[event] ?? {}) : undefined;
}

/** What Claude Code made of stdout. */
type Printed =
  /** Not an answer: plain text, or nothing. `lost` when it looks like one. */
  | { readonly kind: "text"; readonly lost?: string }
  /** An answer it dropped, with everything in it. */
  | { readonly kind: "dropped"; readonly why: string }
  /** An answer whose structured part is for another event, and is left out. */
  | {
      readonly kind: "foreign";
      readonly answer: Json;
      readonly why: string;
    }
  | { readonly kind: "read"; readonly answer: Json; readonly part: Json };

const dropped = (why: string): Printed => ({
  kind: "dropped",
  why: `Claude Code dropped the whole answer: ${why}`,
});

/** The JSON object `text` is, or undefined. */
function objectIn(text: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isJson(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** stdout that is not one JSON object: an answer lost in other text, or just text. */
function notAnObject(text: string): Printed {
  const lost = text.split("\n").some((line) => objectIn(line) !== undefined);
  return lost || text.startsWith("{")
    ? {
        kind: "text",
        lost: "Claude Code read the answer as plain text: stdout must be one JSON object and nothing else",
      }
    : { kind: "text" };
}

/** An answer of the right types, by the event its structured part names. */
function structuredOf(answer: Json, event: string): Printed {
  const part = answer.hookSpecificOutput;
  if (!isJson(part)) return { kind: "read", answer, part: {} };
  const wrong = wrongStructured(part, event);
  if (wrong !== undefined) return dropped(wrong);
  return part.hookEventName === event
    ? { kind: "read", answer, part }
    : {
        kind: "foreign",
        answer,
        why: `Claude Code left out "hookSpecificOutput": it names ${JSON.stringify(part.hookEventName)}, and the event is "${event}"`,
      };
}

function printedOf({ stdout, event }: Readonly<HookAnswer>): Printed {
  const text = stdout.trim();
  const answer = objectIn(text);
  if (answer === undefined) return notAnObject(text);
  if (answer.async === true)
    return dropped('"async": true moves the hook to the background');
  const wrong = wrongField(answer, ANSWER);
  return wrong === undefined ? structuredOf(answer, event) : dropped(wrong);
}

/** What the hook asked for, once Claude Code has read it. */
interface Asked {
  readonly blocks: boolean;
  readonly halts: boolean;
  readonly defers: boolean;
  readonly note?: string;
}

const BLOCK_EXIT = 2;

/** An exit 2 whose script never ran: these two events let the agent stop. */
const NO_SCRIPT = /no such file|can't open/i;
const lostScript = (a: Readonly<HookAnswer>): boolean =>
  a.event === "Stop" && a.stdout.trim() === "" && NO_SCRIPT.test(a.stderr);

const OLDER =
  "Claude Code 2.1.187 drops this answer, exit code included, and lets the action through";

function askedOf(printed: Printed, a: Readonly<HookAnswer>): Asked {
  const exits = a.exitCode === BLOCK_EXIT && !lostScript(a);
  switch (printed.kind) {
    case "text":
      return { blocks: exits, halts: false, defers: false };
    case "dropped":
      return { blocks: exits, halts: false, defers: false, note: OLDER };
    case "foreign":
      return {
        blocks:
          printed.answer.decision === "block" ||
          (exits && a.event === "PreToolUse"),
        halts: printed.answer.continue === false,
        defers: false,
        note: OLDER,
      };
    case "read":
      return readAnswer(printed, exits, a.event);
  }
}

function readAnswer(
  { answer, part }: Extract<Printed, { readonly kind: "read" }>,
  exits: boolean,
  event: string,
): Asked {
  const permission =
    event === "PreToolUse" ? part.permissionDecision : undefined;
  return {
    blocks: exits || answer.decision === "block" || permission === "deny",
    halts: answer.continue === false,
    defers: permission === "ask" || permission === "defer",
  };
}

const noted = ({ note }: Asked) => (note === undefined ? {} : { note });
const stopped = (asked: Asked): HookEffect => ({
  kind: "stopped",
  endsTurn: asked.halts,
  ...noted(asked),
});
const turnEnded = (what: string): HookEffect => ({
  kind: "turn-ended",
  why: `"continue": false ends the turn, and ${what}`,
});

/** What the asked-for thing comes to on each event measured; undefined when it comes to nothing. */
const ON_EVENT: Readonly<
  Record<string, (asked: Asked) => HookEffect | undefined>
> = {
  PreToolUse: (asked) => {
    if (asked.blocks) return stopped(asked);
    if (asked.halts)
      return turnEnded(
        'the tool call still runs: to stop it, answer "decision": "block" or exit 2',
      );
    return asked.defers ? { kind: "asked" } : undefined;
  },
  PostToolUse: (asked) =>
    asked.blocks || asked.halts
      ? { kind: "acted-on", endsTurn: asked.halts, ...noted(asked) }
      : undefined,
  UserPromptSubmit: (asked) =>
    asked.blocks || asked.halts ? stopped(asked) : undefined,
  Stop: (asked) => {
    if (asked.halts)
      return turnEnded("the agent stops, a block beside it or not");
    return asked.blocks ? stopped(asked) : undefined;
  },
};

/** Why an answer that did nothing did nothing. */
function unused(printed: Printed, a: Readonly<HookAnswer>): HookEffect {
  if (printed.kind === "dropped" || printed.kind === "foreign")
    return { kind: "ignored", dropped: "answer", why: printed.why };
  if (printed.kind === "text" && printed.lost !== undefined)
    return { kind: "ignored", dropped: "decision", why: printed.lost };
  // On PreToolUse it was read: what is left of it there is "allow".
  if (
    a.event !== "PreToolUse" &&
    printed.kind === "read" &&
    printed.part.permissionDecision !== undefined
  )
    return {
      kind: "ignored",
      dropped: "decision",
      why: `Claude Code reads "permissionDecision" on PreToolUse only, and the event is "${a.event}"`,
    };
  return { kind: "nothing" };
}

/** What Claude Code does with `answer`. Pure. */
export const claudeCodeAnswerEffect: HookAnswerReader = (answer) => {
  const onEvent = Object.hasOwn(ON_EVENT, answer.event)
    ? ON_EVENT[answer.event]
    : undefined;
  if (onEvent === undefined)
    return {
      kind: "unknown",
      why: `what Claude Code does with an answer on "${answer.event}" has not been measured`,
    };
  const printed = printedOf(answer);
  return onEvent(askedOf(printed, answer)) ?? unused(printed, answer);
};
