/**
 * `claudeCodeAnswerEffect` against what Claude Code did with every answer in
 * `src/testing/hook-answers.test-support.ts` (testbud#1645).
 */
import { describeAnswerSurfaces } from "../../testing/hook-answer-surfaces.test-support.js";
import { claudeCodeAdapter } from "./adapter.js";
import { describe, expect, test } from "vitest";
import {
  ANSWERS,
  answerCases,
  markOf,
  type AnswerCase,
} from "../../testing/hook-answers.test-support.js";
import { claudeCodeAnswerEffect } from "./hook-answer.js";
import {
  CLAUDE_CODE_ANSWERS,
  CLAUDE_CODE_OLDER,
} from "./hook-answers.test-support.js";
import { knownEffect } from "../../core/hook-answer-read.js";

const effectOf = ({ event, given }: AnswerCase) =>
  knownEffect(
    claudeCodeAnswerEffect({
      event,
      exitCode: given.exit ?? 0,
      stdout: given.out ?? "",
      stderr: given.err ?? "",
    }),
  );

/** Answers that let the call through and are read in full. */
const TAKEN: readonly AnswerCase["name"][] = [
  "says nothing",
  "approve",
  "structured allow",
  "an event name and nothing else",
];

describe("what Claude Code does with a hook's answer", () => {
  test.each(answerCases(CLAUDE_CODE_ANSWERS))(
    "$event, $name: $mark",
    (each) => {
      expect(markOf(effectOf(each), each.event)).toBe(each.mark);
    },
  );
  // Guards: a guard that works on the newest version and not on the older one says so.
  test("names the older version exactly where it lets the action through", () => {
    const older = answerCases({ ...CLAUDE_CODE_ANSWERS, ...CLAUDE_CODE_OLDER });
    const newest = answerCases(CLAUDE_CODE_ANSWERS);
    const differ = newest.filter(
      (each, i) => each.mark !== "." && older[i]?.mark === ".",
    );
    const noted = newest.filter((each) => "note" in effectOf(each));
    expect(noted.map(({ name, event }) => `${event}, ${name}`)).toEqual(
      differ.map(({ name, event }) => `${event}, ${name}`),
    );
    expect(differ).not.toEqual([]);
  });
  // Guards: an answer Claude Code took, reported as one it dropped.
  test.each(TAKEN)("PreToolUse, %s: nothing is said to be ignored", (name) => {
    const effects = answerCases(CLAUDE_CODE_ANSWERS)
      .filter((each) => each.name === name && each.event === "PreToolUse")
      .map(effectOf);
    expect(effects).toEqual([{ kind: "nothing" }]);
  });
  test("an event nobody measured is unknown, not allowed", () => {
    expect(
      claudeCodeAnswerEffect({
        event: "PreCompact",
        exitCode: 2,
        stdout: "",
        stderr: "no",
      }).kind,
    ).toBe("unknown");
  });
  test("every answer has a row", () => {
    expect(Object.keys(CLAUDE_CODE_ANSWERS)).toEqual(Object.keys(ANSWERS));
  });
});

describeAnswerSurfaces(claudeCodeAdapter, CLAUDE_CODE_ANSWERS);
