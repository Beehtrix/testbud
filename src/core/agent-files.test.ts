/**
 * Tests for agent-files.ts — which markdown files under an agents directory a
 * harness registers as subagents, by scope, as the dialect records it (#1123).
 */
import { test } from "vitest";
import assert from "node:assert/strict";
import {
  agentFileRuleProblems,
  agentFileVerdict,
  agentLoad,
} from "./agent-files.js";
import type { AgentFileRules } from "./agent-file-rules.js";
import type { PluginLayout } from "./layout.js";
import { thirdHarness } from "../third-harness.test-support.js";

const RULES: AgentFileRules = {
  unnamed: { project: "documentation", plugin: "agent" },
  capturedFrom: "a probe",
};
const dialect = { experimental_agentFiles: RULES };
const layout: PluginLayout = {
  ...thirdHarness.layout,
  surfaces: { agent: [{ dir: ".home/agents", scope: "project" }] },
};
const agentless: PluginLayout = { ...layout, surfaces: {} };
const pluginOnly: PluginLayout = {
  ...layout,
  surfaces: { agent: [{ dir: "agents", scope: "plugin" }] },
};

test("project scope: a file with no `name` is documentation", () => {
  const unnamed = [
    "# Agents in this folder\n\nprose\n",
    "---\ndescription: only a description\n---\nbody\n",
    "---\ntitle: other keys\n---\nbody\n",
    "---\n---\nbody\n",
    "---\nname:\ndescription: a blank name\n---\nbody\n",
    "\n---\nname: late\ndescription: frontmatter not on line one\n---\n",
  ];
  unnamed.forEach((md) => {
    assert.deepEqual(
      agentFileVerdict(md, "project", dialect),
      { kind: "documentation", scope: "project" },
      md,
    );
  });
});

test("project scope: a named file, or one whose frontmatter is dropped, is an agent", () => {
  const agents = [
    "---\nname: real-one\ndescription: reviews a diff\n---\nbody\n",
    // A name with no description is skipped by the harness, not read as
    // documentation: the missing-field charge is the true finding.
    "---\nname: name-only\n---\nbody\n",
  ];
  agents.forEach((md) => {
    assert.deepEqual(agentFileVerdict(md, "project", dialect), {
      kind: "agent",
    });
  });
});

test("plugin scope, or a dialect without the rules: every file is an agent", () => {
  const prose = "# README\n\nprose\n";
  assert.deepEqual(agentFileVerdict(prose, "plugin", dialect), {
    kind: "agent",
  });
  assert.deepEqual(agentFileVerdict(prose, "project", {}), { kind: "agent" });
});

test("rule problems: an agent-less layout, no project folder, no capturedFrom", () => {
  assert.deepEqual(agentFileRuleProblems(RULES, layout), []);
  assert.deepEqual(agentFileRuleProblems(undefined, agentless), []);
  assert.equal(agentFileRuleProblems(RULES, agentless).length, 1);
  assert.equal(agentFileRuleProblems(RULES, pluginOnly).length, 1);
  assert.equal(
    agentFileRuleProblems({ ...RULES, capturedFrom: " " }, layout).length,
    1,
  );
});

test("a file that lacks a field its scope asks for is left out, and says which", () => {
  const both = { name: "n", description: "d" };
  const strict = { kind: "left-out", capturedFrom: "a probe" } as const;
  const unsaid = { kind: "unknown" } as const;
  const loads = { kind: "loads" } as const;
  const undescribed = { project: "not-loaded", plugin: "agent" } as const;
  const lax = { experimental_agentFiles: { ...RULES, undescribed } };
  const rows = [
    [both, "project", lax, { ...loads, lacks: [] }],
    [{ name: "n" }, "project", lax, { ...strict, lacks: ["description"] }],
    [{ description: "d" }, "project", lax, { ...strict, lacks: ["name"] }],
    [{}, "project", lax, { ...strict, lacks: ["name", "description"] }],
    // Guards (#1650): a plugin's subagent charged as missing, though it loads.
    [{ name: "n" }, "plugin", lax, { ...loads, lacks: ["description"] }],
    [{ name: "" }, "plugin", lax, { ...loads, lacks: ["name", "description"] }],
    // Guards: a user charged for what nobody measured on their harness.
    [{}, "plugin", dialect, { ...unsaid, lacks: ["name", "description"] }],
    [{ name: "n" }, "project", {}, { ...unsaid, lacks: ["description"] }],
    [{}, "plugin", {}, { ...unsaid, lacks: ["name", "description"] }],
    [both, "plugin", {}, { ...loads, lacks: [] }],
    // One field nobody measured hides no charge for the other.
    [{}, "project", dialect, { ...strict, lacks: ["name"] }],
  ] as const;
  rows.forEach(([fields, scope, by, answer]) => {
    assert.deepEqual(agentLoad(fields, scope, by), answer);
  });
});
