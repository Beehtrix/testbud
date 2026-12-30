/**
 * `hook-matcher` as a rule module: where a dead matcher is said to be, and its
 * short words, which must keep the matcher the reader looks for and the fix the
 * finding knows. Which matchers are dead is `../core/hook-matcher.test.ts`'s.
 */
import { describe, expect, it } from "vitest";

import type { ScanInput } from "../core/rule.js";
import { ruleInput } from "../testing/rule-input.test-support.js";
import { findingsOf } from "../core/apply-rules.js";
import { hookMatcher } from "./hook-matcher.js";

type Matcher = ScanInput["hookMatcherFindings"][number];

const DEAD: Matcher = {
  kind: "tool-typo",
  event: "PreToolUse",
  matcher: "Wrte",
  message: "the long message",
  at: { path: "hooks.json", line: { kind: "line", line: 4 } },
  harnesses: ["reads-it"],
};
const said = (over: Partial<Matcher>) =>
  findingsOf(
    hookMatcher,
    ruleInput({ hookMatcherFindings: [{ ...DEAD, ...over }] }),
  )[0];

/** Every matcher kind, so a new kind without words shows up here too. */
const EVERY_KIND: readonly Matcher["kind"][] = [
  "tool-typo",
  "invalid-regex",
  "permission-syntax",
  "no-tool-name",
  "mcp-form",
  "mcp-narrow",
  "mcp-misses-declared",
  "mcp-other-name",
  "mcp-undeclared",
  "not-a-source",
];

describe("a dead hook matcher names the matcher and its fix", () => {
  it("sits at the matcher's own file and line", () => {
    expect(said({})).toMatchObject({ path: "hooks.json", line: 4 });
    // Guards: a guessed line where the file is not JSON.
    expect(
      said({ at: { path: "x.toml", line: { kind: "not-json" } } })?.line,
    ).toBeUndefined();
  });

  it.each(EVERY_KIND)("%s", (kind) => {
    const brief = said({ kind, suggestion: "Write" })?.brief;
    // Guards: words that lose the matcher the reader must find.
    if (brief !== undefined) expect(brief.problem).toContain('"Wrte"');
    // Guards: a known fix dropped from the edit.
    if (brief?.edit?.startsWith("use")) expect(brief.edit).toContain('"Write"');
  });

  it("costs nothing where the author may have meant it", () => {
    expect(said({ kind: "mcp-undeclared" })).not.toHaveProperty("price");
    expect(said({ kind: "mcp-narrow" })).not.toHaveProperty("price");
    expect(said({ kind: "mcp-misses-declared" })).not.toHaveProperty("price");
    expect(said({ kind: "mcp-other-name" })?.price).toBe("dead-matcher");
  });

  it("keeps the full message where only it names the fix", () => {
    // Guards: a source matcher's message (it names the event to move to) shortened away.
    expect(said({ kind: "not-a-source", matcher: "init" })?.brief).toBe(
      undefined,
    );
    // Guards: the way forward, which only the message spells as the agent does.
    expect(said({ kind: "mcp-form", matcher: "mcp_" })?.brief).toBe(undefined);
  });

  it.each(["tool-typo", "permission-syntax", "no-tool-name"] as const)(
    "invents no fix for %s when no tool was recognised",
    (kind) => {
      expect(said({ kind, matcher: "a b" })?.brief?.edit).toBeNull();
    },
  );
});
