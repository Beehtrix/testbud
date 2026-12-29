/**
 * What Codex does with a hook's answer: its `HookAnswerReader`.
 *
 * SOURCE. Read from the hooks crate of 0.153.0 (`output_parser.rs`,
 * `schema.rs`, `pre_tool_use.rs`, `post_tool_use.rs`, `user_prompt_submit.rs`,
 * `stop.rs`), then measured on 0.153.0 and 0.180.0, which agree: every row of
 * `hook-answers.test-support.ts`, which the tests hold this function and the
 * installed program to.
 *
 * Three rules that differ from Claude Code's: JSON is read only at exit 0; exit
 * 2 needs a message on stderr and a block needs a reason; one field Codex does
 * not know drops the whole answer.
 *
 * Plain code, no schema library: a compiled hook loads the protocol that holds
 * this function, on every tool call.
 */
// TODO(#1676): not ideal. A recording is right only for the versions it was made
// on; `runHook` should ask the installed agent and keep this as the fallback.
import {
  blank,
  isJson,
  READS,
  structuredDecides,
  given,
  wrongField,
  type Json,
  type Reads,
  type Shape,
} from "./hook-answer-fields.js";
import type {
  HookAnswer,
  HookAnswerReader,
  HookEffect,
} from "../../entries/harness/kit.js";

/** What Codex made of the hook's output. */
type Printed =
  | { readonly kind: "nothing" }
  | {
      readonly kind: "dropped";
      readonly dropped: "answer" | "decision";
      readonly why: string;
    }
  | { readonly kind: "exit-2" }
  | { readonly kind: "read"; readonly answer: Json; readonly part: Json };

const dropped = (why: string): Printed => ({
  kind: "dropped",
  dropped: "answer",
  why: `Codex dropped the whole answer: ${why}`,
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
  if (text.startsWith("{"))
    return dropped("stdout must be one JSON object and nothing else");
  return lost
    ? {
        kind: "dropped",
        dropped: "decision",
        why: "Codex read the answer as plain text: stdout must be one JSON object and nothing else",
      }
    : { kind: "nothing" };
}

function wrongPart(part: Json, shape: Shape): string | undefined {
  return given(part.hookEventName)
    ? wrongField(part, shape)
    : '"hookSpecificOutput" has no "hookEventName"';
}

/** An answer given at exit 0. */
function answered(text: string, reads: Reads): Printed {
  const answer = objectIn(text);
  if (answer === undefined) return notAnObject(text);
  const part = isJson(answer.hookSpecificOutput)
    ? answer.hookSpecificOutput
    : undefined;
  const wrong =
    wrongField(answer, reads.answer) ??
    (part && wrongPart(part, reads.part ?? {})) ??
    reads.refuses(answer, part ?? {});
  return wrong === undefined
    ? { kind: "read", answer, part: part ?? {} }
    : dropped(wrong);
}

const BLOCK_EXIT = 2;

function printedOf(a: Readonly<HookAnswer>, reads: Reads): Printed {
  const text = a.stdout.trim();
  if (a.exitCode === 0) return answered(text, reads);
  if (a.exitCode === BLOCK_EXIT)
    return blank(a.stderr)
      ? dropped("exit 2 needs a message on stderr")
      : { kind: "exit-2" };
  return objectIn(text) === undefined
    ? { kind: "nothing" }
    : dropped(
        `it reads JSON only at exit 0, and the hook exited ${String(a.exitCode)}`,
      );
}

/** What the hook asked for, once Codex has read it. */
interface Asked {
  readonly blocks: boolean;
  readonly halts: boolean;
}

function askedOf(printed: Printed): Asked {
  switch (printed.kind) {
    case "nothing":
    case "dropped":
      return { blocks: false, halts: false };
    case "exit-2":
      return { blocks: true, halts: false };
    case "read":
      return {
        blocks: structuredDecides(printed.part)
          ? printed.part.permissionDecision === "deny"
          : printed.answer.decision === "block",
        halts: printed.answer.continue === false,
      };
  }
}

/** What the asked-for thing comes to on each event measured; undefined when it comes to nothing. */
const ON_EVENT: Readonly<
  Record<string, (asked: Asked) => HookEffect | undefined>
> = {
  PreToolUse: ({ blocks }) =>
    blocks ? { kind: "stopped", endsTurn: false } : undefined,
  // The agent reads why and goes on: `continue: false` does not end its turn here.
  PostToolUse: ({ blocks, halts }) =>
    blocks || halts ? { kind: "acted-on", endsTurn: false } : undefined,
  UserPromptSubmit: ({ blocks, halts }) =>
    blocks || halts ? { kind: "stopped", endsTurn: halts } : undefined,
  Stop: ({ blocks, halts }) => {
    if (halts)
      return {
        kind: "turn-ended",
        why: '"continue": false lets the agent stop, a block beside it or not',
      };
    return blocks ? { kind: "stopped", endsTurn: false } : undefined;
  },
};

/** What Codex does with `answer`. Pure. */
export const codexAnswerEffect: HookAnswerReader = (answer) => {
  const known = Object.hasOwn(READS, answer.event);
  const reads = known ? READS[answer.event] : undefined;
  if (reads === undefined)
    return {
      kind: "unknown",
      why: `what Codex does with an answer on "${answer.event}" has not been measured`,
    };
  const printed = printedOf(answer, reads);
  if (printed.kind === "dropped") return { ...printed, kind: "ignored" };
  return ON_EVENT[answer.event]?.(askedOf(printed)) ?? { kind: "nothing" };
};
