/** What a hook matcher meant for every MCP tool leaves out (#131, #1651). */
import { expect, it } from "vitest";

import { joinedMcpNames } from "./mcp-names.js";
import { nameIn, type Spelling } from "./mcp-matcher.js";
import { narrowMatcherFinding } from "./narrow-matcher.js";

const spelling: Spelling = {
  prefix: "mcp__",
  separator: "__",
  names: joinedMcpNames("mcp__", "__"),
  servers: [],
};

const finding = (matcher: string, declared: readonly string[]) =>
  narrowMatcherFinding(matcher, new RegExp(matcher), { spelling, declared });

// Guards: "silently skips servers" said where every declared one is reached.
it.each(["mcp__\\w+__\\w+", "mcp__[^_]+__[^_]+"])(
  "%s is wide enough for a plain declared name",
  (matcher) => {
    expect(finding(matcher, ["good"])).toBeNull();
  },
);

it.each([
  ["mcp__\\w+__\\w+", "my-server"],
  ["mcp__[^_]+__[^_]+", "my_server"],
])(
  "%s misses the declared %s, and the pattern advised does not",
  (m, server) => {
    const found = finding(m, ["good", server]);
    expect(found?.kind).toBe("mcp-misses-declared");
    expect(found?.message).toContain(`"${server}"`);
    expect(found?.message).not.toContain('"good"');
    expect(nameIn(spelling, server, "tool")).toMatch(
      new RegExp(found?.suggestion ?? "^$"),
    );
  },
);

// Guards: a defect claimed of a server nobody declared.
it("with nothing declared, a miss is only advice", () => {
  expect(finding("mcp__\\w+__\\w+", [])?.kind).toBe("mcp-narrow");
});
