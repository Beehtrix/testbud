/**
 * Where a "Fix first" slot comes from (`src/audit-fix-source.ts`): it names the
 * file, the line and the rule of its finding, and says the finding's own words.
 * What those words must hold is beside each rule (`src/rules/*.test.ts`).
 */
import { describe, expect, it } from "vitest";
import { findingBody } from "./audit-fix-source.js";
import type { AnyFinding } from "./core/rule.js";

const FOUND: AnyFinding = {
  kind: "finding",
  path: "dir/file.md",
  line: 7,
  subject: "greeter",
  message: "it does nothing",
  harnesses: ["reads-it"],
};
const body = (over: Partial<AnyFinding> = {}) =>
  findingBody({ rule: "the-rule", finding: { ...FOUND, ...over } });

describe("a slot read from a finding", () => {
  it("names the finding's place and the rule that found it", () => {
    // Guards: a slot that sends the reader to a guessed file or rule.
    expect(body().source).toEqual({
      kind: "finding",
      at: { path: "dir/file.md", line: 7 },
      rule: "the-rule",
    });
  });

  it("names the unit unless the sentence already quotes it", () => {
    expect(body().names).toEqual(["greeter"]);
    // Guards: the same name printed twice in one slot.
    expect(body({ message: "`greeter` does nothing" }).names).toEqual([]);
  });

  it("says the recommended fix, and the short form on the first screen", () => {
    const said = body({
      fix: { surface: "s", cause: "C", edit: "E", confidence: "likely" },
      brief: { problem: "P", edit: null },
    });
    expect([said.problem, said.edit]).toEqual(["C", "E"]);
    expect(said.brief).toMatchObject({ problem: "P", edit: null });
  });
});
