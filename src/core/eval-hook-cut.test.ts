/**
 * The eval file's hashed text: an edit to `assert` or `skipIf` inside
 * `defineEval({ … })` leaves it alone, any other edit moves it, and an
 * `assert` defined elsewhere and passed as a shorthand still moves it, toward
 * a re-run rather than a wrong replay.
 */
import { describe, it } from "vitest";
import assert from "node:assert/strict";

import { hooklessText, withoutHooks } from "./eval-hook-cut.js";

describe("withoutHooks", () => {
  const file = (assertBody: string, scored = "true"): string =>
    `import { defineEval } from "testbud/eval";\n` +
    `export default defineEval({\n` +
    `  score: () => ${scored},\n` +
    `  assert: (r) => { ${assertBody} },\n` +
    `  "skipIf": () => false,\n` +
    `});\n`;

  it("an assert or skipIf edit leaves the hashed text alone", () => {
    // Guards: a threshold edit replays (assert re-runs on the replayed report).
    assert.equal(
      withoutHooks("x.eval.mjs", file("if (r.n < 1) throw 0;")),
      withoutHooks("x.eval.mjs", file("if (r.n < 9) throw 0;")),
    );
  });

  it("any other edit moves it", () => {
    assert.notEqual(
      withoutHooks("x.eval.mjs", file("x")),
      withoutHooks("x.eval.mjs", file("x", "false")),
    );
  });

  it("a shorthand `assert` is cut, its definition elsewhere is not", () => {
    const at = (n: number): string =>
      `const assert = (r) => r.n < ${n};\ndefineEval({ a: 1, assert });\n`;
    // Guards: the documented gap fails toward stale, never toward a replay.
    assert.notEqual(
      withoutHooks("x.eval.mjs", at(1)),
      withoutHooks("x.eval.mjs", at(9)),
    );
  });

  it("finds `defineEval` called on a namespace too, and leaves other calls alone", () => {
    const ns = `export default t.defineEval({ assert: () => 1, a: 2 });\nother({ assert: 3 });\n`;
    assert.equal(
      withoutHooks("x.eval.mjs", ns),
      `export default t.defineEval({ , a: 2 });\nother({ assert: 3 });\n`,
    );
    assert.equal(
      withoutHooks("x.eval.mjs", "defineEval(spec);"),
      "defineEval(spec);",
    );
  });
});

/** The file whose spec is `{…}`, as if its hooks had never been written. */
const hookless = (spec: string): string =>
  hooklessText("x.eval.ts", `export default defineEval(${spec});\n`).slice(
    "export default defineEval(".length,
    -");\n".length,
  );

const HOOK = "assert: (r) => r.n > 0";

describe("hooklessText", () => {
  // Guards: a first hook added, or the last one removed, asks for no new run.
  it.each([
    ["first", `{ ${HOOK}, a: 1 }`, "{ a: 1 }"],
    ["middle", `{ a: 1, ${HOOK}, b: 2 }`, "{ a: 1, b: 2 }"],
    ["last", `{ a: 1, ${HOOK} }`, "{ a: 1 }"],
    ["last, comma kept", `{ a: 1, ${HOOK}, }`, "{ a: 1, }"],
    ["two, last", `{ a: 1, ${HOOK}, skipIf: g }`, "{ a: 1 }"],
    ["two, apart", `{ ${HOOK}, a: 1, skipIf: g }`, "{ a: 1 }"],
    ["the only one", `{ ${HOOK} }`, "{ }"],
    ["a line first", `{\n  ${HOOK},\n  a: 1,\n}`, "{\n  a: 1,\n}"],
    ["a line last", `{\n  a: 1,\n  ${HOOK},\n}`, "{\n  a: 1,\n}"],
    [
      "two lines last",
      `{\n  a: 1,\n  ${HOOK},\n  skipIf: g,\n}`,
      "{\n  a: 1,\n}",
    ],
    [
      "under a blank line",
      `{\n  a: 1,\n\n  ${HOOK},\n  b: 2,\n}`,
      "{\n  a: 1,\n  b: 2,\n}",
    ],
    [
      "with comments of its own",
      `{\n  a: 1, // of a\n  // of it\n  ${HOOK}, // of it\n  // of b\n  b: 2,\n}`,
      "{\n  a: 1, // of a\n  // of b\n  b: 2,\n}",
    ],
    ["none", "{ a: 1, b: 2 }", "{ a: 1, b: 2 }"],
    ["none, not a literal", "spec", "spec"],
    ["a method", "{ a: 1, assert(r) { throw r; } }", "{ a: 1 }"],
  ])("a hook written %s leaves no trace", (_where, spec, left) => {
    assert.equal(hookless(spec), left);
  });

  it("an `assert` that is no hook of `defineEval` stays", () => {
    const other = "{ a: check({ assert: 1 }), b: 2 }";
    assert.equal(hookless(other), other);
  });

  it("a hook that itself calls `defineEval` goes whole", () => {
    assert.equal(
      hookless(`{ a: 1, assert: () => defineEval({ ${HOOK} }) }`),
      "{ a: 1 }",
    );
  });

  it("any other edit moves it, a comment included", () => {
    assert.notEqual(hookless(`{ a: 1, ${HOOK} }`), hookless("{ a: 2 }"));
    assert.notEqual(hookless("{ a: 1 /* why */ }"), hookless("{ a: 1 }"));
  });
});
