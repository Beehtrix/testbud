/**
 * Everything in testbud that says what a hook's answer did, held to one agent's
 * table of what it did on the real program (`hook-answers.test-support.ts`):
 * `runHook`, `check.hook`, the audit, and the refusals testbud writes itself.
 * Each adapter's `hook-answer.test.ts` calls this with its own table.
 */
import { describe, expect, test } from "vitest";

import { check } from "../check.js";
import { decisionJson, type EditHookEvent } from "../core/edit-hook.js";
import { knownEffect } from "../core/hook-answer-read.js";
import type { HarnessAdapter } from "../core/adapter.js";
import { mapView } from "../core/map-view.js";
import { judgeHook, runHook } from "../run-hook.js";
import {
  answerCases,
  hookLine,
  markOf,
  wiredFor,
  type AnswerCase,
  type MarkTable,
} from "./hook-answers.test-support.js";
import { scanOne } from "./scan-one.test-support.js";

type Agent = Pick<HarnessAdapter, "layout" | "dialect"> &
  Required<Pick<HarnessAdapter, "hookProtocol">>;

const answerOf = ({ event, given }: AnswerCase) => ({
  event,
  exitCode: given.exit ?? 0,
  stdout: given.out ?? "",
  stderr: given.err ?? "",
});

/** What the audit says of a hook that gives this answer on its event. */
const audited = (agent: Agent, each: AnswerCase): readonly string[] => {
  const files = wiredFor(agent.layout, each.event, hookLine(each.given));
  return scanOne(mapView(files, "/r"), agent).hookBlockFindings.map(
    (f) => f.message,
  );
};

const titled = ({ event, name }: AnswerCase) => `${event}, ${name}`;

/** An answer whose refusal is all it says, at exit 0. */
const REFUSED_IN_VAIN: readonly AnswerCase["name"][] = [
  "deny in the field of block",
  "structured deny with no event name",
];

const refusedInVain = (cases: readonly AnswerCase[]) =>
  cases.filter(
    ({ name, event }) =>
      event === "PreToolUse" && REFUSED_IN_VAIN.includes(name),
  );

const runCase = ({ hookProtocol }: Agent, each: AnswerCase) =>
  runHook(
    hookLine(each.given),
    { hook_event_name: each.event },
    {
      protocol: hookProtocol,
      sandbox: { dangerouslyUnsandboxed: "a hook this file wrote" },
    },
  );

function describeReaders(agent: Agent, cases: readonly AnswerCase[]): void {
  describe("every reader of a hook's answer agrees with the program", () => {
    test.each(cases)("the verdict: $event, $name: $mark", (each) => {
      const judged = judgeHook(answerOf(each), agent.hookProtocol);
      const blocks = /^[SA]/.test(each.mark);
      // Guards: a verdict taken from the words of the answer (testbud#1645).
      expect(judged.blocked).toBe(blocks);
      expect(judged.blockedBy.length > 0).toBe(blocks);
    });

    // Guards (P0): a working hook called broken.
    test("the audit reports no answer that stops the action", () => {
      const wrong = cases.filter(
        (each) => each.mark.startsWith("S") && audited(agent, each).length > 0,
      );
      expect(wrong.map(titled)).toEqual([]);
    });

    test.each(refusedInVain(cases))(
      "$name: the run and the audit both say the call goes ahead, and why",
      (each) => {
        const run = runCase(agent, each);
        expect(run.verdict).toBe("allowed");
        expect(markOf(knownEffect(run.effect), each.event)).toBe(each.mark);
        const why = "why" in run.effect ? run.effect.why : "";
        expect(why).not.toBe("");
        const checked = check.hook("PreToolUse", { blocked: true }).eval(run);
        expect(checked.verdict).toBe("fail");
        expect(checked.message).toContain(why);
        expect(audited(agent, each)).toEqual([expect.stringContaining(why)]);
      },
    );
  });
}

export function describeAnswerSurfaces(agent: Agent, table: MarkTable): void {
  describeReaders(agent, answerCases(table));

  // Guards: a refusal testbud writes that this agent drops.
  test.each<EditHookEvent>(["PreToolUse", "PostToolUse"])(
    "a refusal testbud writes on %s is acted on",
    (event) => {
      const stdout = decisionJson(
        event,
        { kind: "block", reason: "no" },
        agent.hookProtocol,
      );
      const judged = judgeHook(
        { event, exitCode: 0, stdout, stderr: "" },
        agent.hookProtocol,
      );
      expect(judged.blocked).toBe(true);
    },
  );
}
