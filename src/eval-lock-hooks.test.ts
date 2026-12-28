/**
 * Adding or removing an eval's hooks (`assert`, `skipIf`) through the built
 * CLI: they run again on a replay, so the recorded answers still stand and
 * `--check` asks for no new run. The cut itself is `src/core/eval-hook-cut.ts`.
 */
import { afterAll, describe, expect, test } from "vitest";

import {
  EvalProjects,
  EVAL_ENTRY,
  type EvalProject,
} from "./eval-project.test-support.js";

const projects = new EvalProjects();
afterAll(() => {
  projects.remove();
});

const specWith = (hooks: string, scored = "1"): string =>
  `{
    cases: () => [{ n: 0 }],
    trials: 1,
    task: () => ({ prompt: "task" }),
    score: () => ${scored},
    report: (s, i) => ({ n: stat({ id: "t:n" }, (xs) => xs.length)(s, i) }),
    env: { kind: "local", inherit: "all", reason: "a fake agent binary" },
    model: "claude-sonnet-4-6-20260101",${hooks}
  }`;

const IMPORTS = `import { defineEval, stat } from ${JSON.stringify(EVAL_ENTRY)};\n`;

type FileOf = (hooks: string, scored?: string) => string;

const lone: FileOf = (hooks, scored) =>
  `${IMPORTS}export default defineEval(${specWith(hooks, scored)});\n`;
const named: FileOf = (hooks, scored) =>
  `${IMPORTS}export default { a: defineEval(${specWith(hooks, scored)}) };\n`;

const NONE = "";
const ASSERT = "\n    assert: (r) => r.n.atLeast(1),";
const SKIP = "\n    skipIf: () => undefined,";
const FAILS = "\n    assert: (r) => r.n.atLeast(9),";

const LOCKS = ".testbud/eval-locks";
const recordedOf = async (text: string): Promise<EvalProject> => {
  const p = projects.project({ "x.eval.mjs": text });
  const r = await p.run("eval", "--update", "x.eval.mjs");
  expect(r.code, r.out).toBe(0);
  // Guards: a skipped eval records nothing, and every row below is vacuous.
  expect(p.filesIn(LOCKS)).toHaveLength(1);
  return p;
};

const check = (p: EvalProject, text: string) =>
  projects.copy(p, { "x.eval.mjs": text }).run("eval", "--check", "x.eval.mjs");

test("a lock names the hook-free text where the old cut left something", async () => {
  // Guards: the row that strips the field below strips one that was there.
  const p = await recordedOf(lone(ASSERT));
  expect(p.read(p.filesIn(LOCKS).at(0) ?? "")).toContain('"hookless"');
});

describe.each([
  ["a lone eval", lone],
  ["a named eval", named],
])("%s", (_what, fileOf) => {
  test.each([
    ["a first assert added", NONE, ASSERT],
    ["the last hook removed", ASSERT, NONE],
    ["a skipIf added beside an assert", ASSERT, ASSERT + SKIP],
    ["both removed", ASSERT + SKIP, NONE],
  ])("%s replays", async (_edit, from, to) => {
    const r = await check(await recordedOf(fileOf(from)), fileOf(to));
    expect(r.code, r.out).toBe(0);
  });

  test("an added assert is run on the recorded answers", async () => {
    // Guards: "unchanged" must not mean the new assert was never looked at.
    const r = await check(await recordedOf(fileOf(NONE)), fileOf(FAILS));
    expect(r.code, r.out).toBe(1);
    expect(r.out).not.toContain("STALE");
  });

  test("an edit beside an added assert still asks for a run", async () => {
    const r = await check(await recordedOf(fileOf(NONE)), fileOf(ASSERT, "0"));
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("STALE");
  });

  test("a lock an earlier testbud recorded replays as before", async () => {
    // Guards: upgrading testbud asks for no paid run.
    const p = await recordedOf(fileOf(ASSERT));
    const lock = p.filesIn(LOCKS).at(0) ?? "";
    const text = p.read(lock);
    p.write({ [lock]: text.replace(/\n *"hookless": "[^"]*",/u, "") });
    expect(p.read(lock)).not.toContain('"hookless"');
    const r = await check(p, fileOf(ASSERT.replace("1", "0")));
    expect(r.code, r.out).toBe(0);
  });
});

test("in a file tracked whole, an edit to a hook asks for a run", async () => {
  // Guards (P0): `b` scores by what `a`'s hook sets, so it must not replay.
  const file = (weight: number): string =>
    `${IMPORTS}let weight = 1;
console.log("a statement, so the file is tracked whole");
export default {
  a: defineEval(${specWith(`\n    assert: (weight = ${String(weight)}, (r) => r.n.atLeast(1)),`)}),
  b: defineEval(${specWith(NONE, "weight")}),
};
`;
  const p = projects.project({ "x.eval.mjs": file(2) });
  const recorded = await p.run("eval", "--update", "x.eval.mjs");
  expect(recorded.code, recorded.out).toBe(0);
  const same = await check(p, file(2));
  expect(same.code, same.out).toBe(0);
  const r = await check(p, file(3));
  expect(r.code, r.out).toBe(1);
  expect(r.out).toContain("STALE");
});
