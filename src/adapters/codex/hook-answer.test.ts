/**
 * `codexAnswerEffect` against what Codex did with every answer in
 * `src/testing/hook-answers.test-support.ts` (testbud#1645).
 */
import { describeAnswerSurfaces } from "../../testing/hook-answer-surfaces.test-support.js";
import { codexAdapter } from "./adapter.js";
import { describe, expect, test } from "vitest";
import { knownEffect } from "../../core/hook-answer-read.js";
import {
  answerCases,
  markOf,
} from "../../testing/hook-answers.test-support.js";
import { codexAnswerEffect } from "./hook-answer.js";
import { CODEX_ANSWERS } from "./hook-answers.test-support.js";

describe("what Codex does with a hook's answer", () => {
  test.each(answerCases(CODEX_ANSWERS))(
    "$event, $name: $mark",
    ({ event, given, mark }) => {
      const effect = codexAnswerEffect({
        event,
        exitCode: given.exit ?? 0,
        stdout: given.out ?? "",
        stderr: given.err ?? "",
      });
      expect(markOf(knownEffect(effect), event)).toBe(mark);
    },
  );
  test("an event nobody measured is unknown, not allowed", () => {
    expect(
      codexAnswerEffect({
        event: "PreCompact",
        exitCode: 2,
        stdout: "",
        stderr: "no",
      }).kind,
    ).toBe("unknown");
  });
});

describeAnswerSurfaces(codexAdapter, CODEX_ANSWERS);
