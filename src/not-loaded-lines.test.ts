import { describe, expect, it } from "vitest";

import { notLoadedLines } from "./not-loaded-lines.js";

const doc = (path: string, why = "nothing loads it") => ({
  surface: "agent" as const,
  entry: { path },
  why,
});

describe("what no harness loads, in words", () => {
  it("one file is named with its reason", () => {
    expect(notLoadedLines([doc("agents/a.md")])).toEqual([
      "  · agent agents/a.md: nothing loads it",
    ]);
  });

  it("many files with one reason are one line", () => {
    // Guards: the same sentence printed once for each page in a docs folder.
    const pages = ["a", "b", "c", "d", "e"].map((n) => doc(`agents/${n}.md`));
    expect(notLoadedLines(pages)).toEqual([
      "  · 5 agents (agents/a.md, agents/b.md, agents/c.md and 2 more): nothing loads it",
    ]);
  });

  it("another reason is another line", () => {
    const lines = notLoadedLines([doc("agents/a.md"), doc("b/c.md", "deep")]);
    expect(lines).toHaveLength(2);
  });
});
