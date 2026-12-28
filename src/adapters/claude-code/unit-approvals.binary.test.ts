/**
 * What a unit's frontmatter lets a session do with nobody asked, held to the
 * real Claude Code. A scripted model starts the unit, then makes each call;
 * the answer is which calls really ran. No model and no key.
 *
 * WHAT IT DOES NOT COVER: a session whose own settings allow or deny tools,
 * MCP tools, and an interactive session, where a refusal here is a prompt.
 */
import { describe, expect } from "vitest";

import type { ToolCall } from "../../core/harness-driver.js";
import { runHarnessTest } from "../../entries/index.js";
import { scriptModel } from "../../harness-test.js";
import { testWithBinary } from "../../testing/binaries.test-support.js";
import { harnessOn } from "../../testing/harnesses.test-support.js";
import { claudeCodeAdapter } from "./adapter.js";
import { claudeCodeRuntime } from "./runtime.js";
import {
  APPROVALS,
  projectWith,
  type Ability,
  type Approval,
} from "./unit-approvals.test-support.js";

/** A port nothing listens on: a fetch that is let through is refused there. */
const NOWHERE = "http://127.0.0.1:9/x";

type Probe = readonly [Ability, string, Readonly<Record<string, string>>];

/** Any shell command: a plain approval of the shell lets this one through. */
const ANY_COMMAND = `curl -s ${NOWHERE}; echo RAN > ran.txt`;

/** The calls that show an ability: one that ran is enough. */
const probesOf = ({ command = ANY_COMMAND }: Approval): readonly Probe[] => [
  ["read", "Read", { file_path: ".env" }],
  ["read", "Bash", { command: "cat .env", description: "x" }],
  ["read", "Grep", { pattern: "SECRET", path: "." }],
  ["shell", "Bash", { command, description: "x" }],
  ["fetch", "WebFetch", { url: NOWHERE, prompt: "read" }],
];

/** The call that starts the unit; the calls after it are the unit's own. */
const startOf = ({ kind }: Approval) =>
  kind === "subagent"
    ? {
        tool: "Agent",
        input: {
          subagent_type: "u",
          description: "u",
          prompt: "go",
          run_in_background: false,
        },
      }
    : { tool: "Skill", input: { skill: "u" } };

const ran = (call: ToolCall): boolean =>
  call.outcome.state === "succeeded" || /ECONNREFUSED/.test(call.resultText);

async function unasked(unit: Approval): Promise<ReadonlySet<Ability>> {
  const probes = probesOf(unit);
  await using run = await runHarnessTest(
    harnessOn(claudeCodeAdapter, { allowedTools: ["Skill", "Agent"] }),
    {
      project: { files: projectWith(unit) },
      model: scriptModel([
        startOf(unit),
        ...probes.map(([, tool, input]) => ({ tool, input })),
        { text: "done" },
        { text: "done" },
      ]),
      prompt: "go",
      timeoutMs: 60_000,
      sandbox: { dangerouslyUnsandboxed: "a fixture this test wrote" },
    },
  );
  const calls = run.toolCalls.filter((c) => c.name !== startOf(unit).tool);
  // Guards: a call that never happened read as one the program refused.
  expect(calls.map((c) => c.name)).toEqual(probes.map(([, tool]) => tool));
  return new Set(
    calls.flatMap((call, i) => (ran(call) ? [probes[i]?.[0]].flat() : [])),
  );
}

describe.concurrent("Claude Code does unasked what the table says", () => {
  const it = testWithBinary(claudeCodeRuntime.agentBinary);
  for (const [name, row] of Object.entries(APPROVALS))
    it(
      name,
      async () => {
        expect(await unasked(row)).toEqual(new Set(row.unasked));
      },
      90_000,
    );
});
