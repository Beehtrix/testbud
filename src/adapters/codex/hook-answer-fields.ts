/**
 * The fields Codex reads in a hook's answer on each event, and the ones it
 * knows and refuses. One field outside this list, or of another type, drops the
 * whole answer. The source and the runs behind it are named in `hook-answer.ts`.
 */
export type Json = Readonly<Record<string, unknown>>;

export const isJson = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What a field takes, in the words of an error message. */
interface Takes {
  readonly wants: string;
  readonly ok: (value: unknown) => boolean;
}
export type Shape = Readonly<Record<string, Takes>>;

const TRUTH: Takes = {
  wants: "true or false",
  ok: (v) => typeof v === "boolean",
};
const orNull = ({ wants, ok }: Takes): Takes => ({
  wants,
  ok: (v) => v === null || ok(v),
});
const TEXT = orNull({ wants: "text", ok: (v) => typeof v === "string" });
const OBJECT = orNull({ wants: "an object", ok: isJson });
const ANYTHING: Takes = { wants: "anything", ok: () => true };
const oneOf = (...words: readonly string[]): Takes =>
  orNull({
    wants: `one of ${words.map((w) => JSON.stringify(w)).join(", ")}`,
    ok: (v) => typeof v === "string" && words.includes(v),
  });

/** The names `hookEventName` takes. Any of them will do, on any event. */
const EVENT_NAME: Takes = oneOf(
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PreCompact",
  "PostCompact",
  "SessionStart",
  "UserPromptSubmit",
  "SubagentStart",
  "SubagentStop",
  "Stop",
  "Interrupt",
);

const COMMON: Shape = {
  continue: TRUTH,
  suppressOutput: TRUTH,
  stopReason: TEXT,
  systemMessage: TEXT,
  reason: TEXT,
};
const STRUCTURED: Shape = {
  hookEventName: EVENT_NAME,
  additionalContext: TEXT,
};

/** What Codex reads on one event: the fields it knows, and the ones it knows and refuses. */
export interface Reads {
  readonly answer: Shape;
  /** Undefined where the event has no structured part. */
  readonly part?: Shape;
  /** Why an answer whose types are right is still dropped, when it is. */
  readonly refuses: (answer: Json, part: Json) => string | undefined;
}

/** The first field of `json` outside `shape`, or of another type, as a sentence. */
export function wrongField(json: Json, shape: Shape): string | undefined {
  const wrong = Object.keys(json).find(
    (name) => !(Object.hasOwn(shape, name) && shape[name]?.ok(json[name])),
  );
  if (wrong === undefined) return undefined;
  const takes = Object.hasOwn(shape, wrong) ? shape[wrong] : undefined;
  return takes === undefined
    ? `it does not know the field "${wrong}" on this event`
    : `"${wrong}" is ${JSON.stringify(json[wrong])}, and it takes ${takes.wants}`;
}

export const blank = (v: unknown): boolean =>
  typeof v !== "string" || v.trim() === "";
export const given = (v: unknown): boolean => v !== undefined && v !== null;

/** The top-level decision's own rules, the same on every event. */
function legacyRefusal(answer: Json): string | undefined {
  if (answer.decision === "approve") return '"approve" is not supported';
  if (answer.decision === "block" && blank(answer.reason))
    return 'a "block" needs a "reason"';
  if (!given(answer.decision) && given(answer.reason))
    return 'a "reason" needs a "decision"';
  return undefined;
}

const DECISION_RULES: Readonly<
  Record<string, (part: Json) => string | undefined>
> = {
  deny: (part) =>
    blank(part.permissionDecisionReason)
      ? 'a "deny" needs a "permissionDecisionReason"'
      : undefined,
  ask: () => '"ask" is not supported',
  allow: (part) =>
    given(part.updatedInput)
      ? undefined
      : '"allow" is supported only beside "updatedInput"',
};

/** The rules of a structured permission decision. */
function permissionRefusal(part: Json): string | undefined {
  const decision = part.permissionDecision;
  if (given(part.updatedInput) && decision !== "allow")
    return '"updatedInput" needs "permissionDecision": "allow"';
  return typeof decision === "string"
    ? DECISION_RULES[decision]?.(part)
    : 'a "permissionDecisionReason" needs a "permissionDecision"';
}

/** Whether the structured part decides. The top-level decision is then left out. */
export const structuredDecides = (part: Json): boolean =>
  [
    part.permissionDecision,
    part.permissionDecisionReason,
    part.updatedInput,
  ].some(given);

function preToolRefusal(answer: Json, part: Json): string | undefined {
  if (answer.continue === false)
    return '"continue": false is not supported before a tool call';
  if (given(answer.stopReason))
    return '"stopReason" is not supported before a tool call';
  if (answer.suppressOutput === true)
    return '"suppressOutput" is not supported';
  return structuredDecides(part)
    ? permissionRefusal(part)
    : legacyRefusal(answer);
}

export const READS: Readonly<Record<string, Reads>> = {
  PreToolUse: {
    answer: {
      ...COMMON,
      decision: oneOf("approve", "block"),
      hookSpecificOutput: OBJECT,
    },
    part: {
      ...STRUCTURED,
      permissionDecision: oneOf("allow", "deny", "ask"),
      permissionDecisionReason: TEXT,
      updatedInput: ANYTHING,
    },
    refuses: preToolRefusal,
  },
  PostToolUse: {
    answer: {
      ...COMMON,
      decision: oneOf("block"),
      hookSpecificOutput: OBJECT,
    },
    part: STRUCTURED,
    refuses: (answer) =>
      answer.suppressOutput === true
        ? '"suppressOutput" is not supported'
        : legacyRefusal(answer),
  },
  UserPromptSubmit: {
    answer: {
      ...COMMON,
      decision: oneOf("block"),
      hookSpecificOutput: OBJECT,
    },
    part: STRUCTURED,
    refuses: legacyRefusal,
  },
  Stop: {
    answer: { ...COMMON, decision: oneOf("block") },
    refuses: legacyRefusal,
  },
};
