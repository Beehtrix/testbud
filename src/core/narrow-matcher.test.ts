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

// Guards: points taken for a server the author left out on purpose.
it.each([
  ["^mcp__(?!internal__).*__.*$", "internal"],
  ["mcp__(?!my-)[\\w-]+__.*", "my-server"],
  ["mcp__(?!Google_Calendar__).*", "Google_Calendar"],
  ["mcp__(?!42__).*", "42"],
])("%s leaves %s out by name, and that is no finding", (matcher, server) => {
  expect(finding(matcher, [server, "public"])).toBeNull();
});

// Guards: one server left out on purpose hiding another the pattern cannot match.
it("a server missed for its shape is still found beside one left out by name", () => {
  const found = finding("mcp__(?!internal__)\\w+__.*", [
    "internal",
    "my-server",
  ]);
  expect(found?.message).toContain('"my-server"');
  expect(found?.message).not.toContain('"internal"');
});

// Guards: a defect claimed of a server nobody declared.
it("with nothing declared, a miss is only advice", () => {
  expect(finding("mcp__\\w+__\\w+", [])?.kind).toBe("mcp-narrow");
});
