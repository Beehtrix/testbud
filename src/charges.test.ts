/**
 * One problem written in several files is one charge that names all of them.
 * That a charge names the right file at all is held for every row and every
 * agent by `planted-problems.test.ts`.
 */
import { describe, expect, it } from "vitest";

import { reportDeductions, type DeductionId } from "./score-core.js";
import { reportWith, type Fragment } from "./score-fixtures.test-support.js";

/** The places of each charge `row` makes on a clean report with `parts` in it. */
const placesOf = (row: DeductionId, ...parts: readonly Fragment[]) =>
  reportDeductions(reportWith(parts))
    .filter(({ id }) => id === row)
    .flatMap(({ charges }) =>
      charges.map(({ places }) => places.map(({ path }) => path)),
    );

const wiredIn = (file: string, event = "PreToolUse"): Fragment => ({
  hookInventory: [
    {
      harness: { name: "x", pluginRootTokens: ["$PLUGIN"] },
      file,
      event,
      line: { kind: "compiled", files: ["$PLUGIN/gate.mjs"] },
    },
  ],
});

describe("a missing hook script", () => {
  const gone: Fragment = {
    hooks: [{ script: "/x/gate.mjs", status: "missing" }],
  };

  it("is one charge, in every config file that wires it", () => {
    // Guards: the script charged once per file (15 points become 30), and a
    // second file that still wires it left out (testbud#1126).
    expect(
      placesOf("missing-hook", gone, wiredIn("a.json"), wiredIn("b.json")),
    ).toEqual([["a.json", "b.json"]]);
  });

  it("names a config file once, however many events wire it there", () => {
    expect(
      placesOf(
        "missing-hook",
        gone,
        wiredIn("a.json"),
        wiredIn("a.json", "Stop"),
      ),
    ).toEqual([["a.json"]]);
  });
});

describe("a hook that cannot block", () => {
  const cannotBlock = (scriptPath: string | null): Fragment => ({
    hookBlockFindings: [{ configFile: "a.json", scriptPath }],
  });

  it("is one charge, at its config file and the script to edit", () => {
    // Guards: only the config file named when the mistake is in the script (testbud#1126).
    expect(placesOf("hook-block", cannotBlock("/x/hooks/gate.mjs"))).toEqual([
      ["a.json", "hooks/gate.mjs"],
    ]);
  });

  it("names the config file alone when the command is written in it", () => {
    expect(placesOf("hook-block", cannotBlock(null))).toEqual([["a.json"]]);
  });
});

describe("a wrong tool name", () => {
  const agent = (path: string, ...tools: readonly string[]): Fragment => ({
    agents: [
      {
        path,
        toolIssues: tools.map((tool) => ({ tool })),
        mcpToolIssues: [],
        disallowedToolIssues: [],
      },
    ],
  });

  it("is one charge, at every agent that lists it", () => {
    // Guards: one name copied into many agents charged once per agent (#1100).
    expect(
      placesOf(
        "dead-tool",
        agent("a.md", "Reed"),
        agent("b.md", "Reed", "Wriet"),
      ),
    ).toEqual([["a.md", "b.md"], ["b.md"]]);
  });
});
