/**
 * `subagent-frontmatter` as a rule module: what a missing field costs, and when
 * it is worth recommending a fix. Which fields are missing is core's.
 */
import { describe, expect, it } from "vitest";

import { ruleInput } from "../testing/rule-input.test-support.js";
import { subagentFrontmatter } from "./subagent-frontmatter.js";

const missing = (...fields: readonly ("name" | "description")[]) =>
  subagentFrontmatter.findings(
    ruleInput({
      frontmatterIssues: [
        {
          path: "agents/broken.md",
          missing: fields,
          message: "m",
          harnesses: ["reads-it"],
        },
      ],
    }),
  )[0];

describe("subagent-frontmatter", () => {
  it("recommends the missing field at the agent's file", () => {
    const f = missing("description");
    expect(f).toMatchObject({ path: "agents/broken.md", price: "frontmatter" });
    expect(f?.fix?.edit).toContain('Add the missing description to "agents/');
  });

  it("an agent with no name costs the same and gets no fix that says it never dispatches", () => {
    const f = missing("name", "description");
    expect(f?.price).toBe("frontmatter");
    // Guards: an agent that loads under its file name told it cannot run (#1101).
    expect(f?.fix).toBeUndefined();
  });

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
