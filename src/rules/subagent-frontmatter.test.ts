/**
 * `subagent-frontmatter` as a rule module: what a missing field costs, and when
 * it is worth recommending a fix. Which fields are missing is core's.
 */
import { describe, expect, it } from "vitest";

import { ruleInput } from "../testing/rule-input.test-support.js";
import { subagentFrontmatter } from "./subagent-frontmatter.js";

const missing = (
  load: "loads" | "left-out" | "unknown",
  ...fields: readonly ("name" | "description")[]
) =>
  subagentFrontmatter.findings(
    ruleInput({
      frontmatterIssues: [
        {
          path: "agents/broken.md",
          missing: fields,
          load,
          message: "m",
          harnesses: ["reads-it"],
        },
      ],
    }),
  )[0];

describe("subagent-frontmatter", () => {
  it("recommends the missing field at the agent's file", () => {
    const f = missing("left-out", "description");
    expect(f).toMatchObject({ path: "agents/broken.md", price: "frontmatter" });
    expect(f?.fix?.edit).toContain('Add the missing description to "agents/');
  });

  it.each(["loads", "unknown"] as const)(
    "one that %s without the field costs nothing and gets no fix",
    (load) => {
      const f = missing(load, "name", "description");
      expect(f).not.toHaveProperty("price");
      // Guards: an agent that loads under its file name told it cannot run (#1101).
      expect(f?.fix).toBeUndefined();
    },
  );

  it("a bad value costs less than a missing field: the agent still runs", () => {
    const [f] = subagentFrontmatter.findings(
      ruleInput({
        frontmatterValueIssues: [
          { path: "a.md", value: "sonet", message: "m", harnesses: ["h"] },
        ],
      }),
    );
    expect(f?.price).toBe("frontmatter-value");
  });
});
