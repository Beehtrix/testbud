import { expect, test } from "vitest";

import { runAdapterConformance } from "../adapter-conformance.js";
import { sharedSuite } from "../testing/harnesses.test-support.js";
import type { HookAnswerReader } from "./hook-answer-effect.js";
import { answerReaderProblems } from "./hook-answer-problems.js";

const stopped = { kind: "stopped", endsTurn: false } as const;

/** What is wrong with each reader, as the message says it, and the reader. */
const WRONG: readonly (readonly [string, HookAnswerReader])[] = [
  [
    "throws",
    ({ exitCode, stdout }) => {
      if (stdout !== "") JSON.parse(stdout);
      return exitCode === 0 ? { kind: "nothing" } : stopped;
    },
  ],
  ["a hook that said nothing", () => stopped],
  ["stops nothing", () => ({ kind: "unknown", why: "not measured" })],
];

sharedSuite("a hook protocol's reader of answers", (adapter) => {
  test("the registered adapter passes", () => {
    expect(answerReaderProblems(adapter.dialect, adapter.hookProtocol)).toEqual(
      [],
    );
  });

  test("an adapter without one passes", () => {
    const { blockExitCode } = adapter.hookProtocol;
    expect(answerReaderProblems(adapter.dialect, { blockExitCode })).toEqual(
      [],
    );
  });

  test.each(WRONG)("the kit reports one that is wrong: %s", (wrong, reader) => {
    const { failures } = runAdapterConformance({
      ...adapter,
      hookProtocol: {
        ...adapter.hookProtocol,
        experimental_answerEffect: reader,
      },
    });
    expect(failures).toEqual([expect.stringContaining(wrong)]);
  });
});
