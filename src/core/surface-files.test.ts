/** Which files of a listed folder a harness loads, and which folder a path is in. */
import { describe, expect, test } from "vitest";

import { thirdHarness } from "../third-harness.test-support.js";
import { SESSION_SKILL_FILE, type PluginLayout } from "./layout.js";
import { entryNameIn, isLoadable, isRefusedMarkdown } from "./surface-files.js";

const agents = {
  dir: ".one/helpers",
  scope: "project",
  suffixes: [".md", ".agent.md"],
} as const;
const rules = {
  dir: ".one/rules",
  scope: "project",
  suffixes: [".mdc"],
} as const;

const layout: PluginLayout = {
  ...thirdHarness.layout,
  surfaces: {
    skill: [{ dir: "skills", scope: "plugin" }],
    agent: [agents, { dir: "helpers", scope: "plugin" }],
    command: [{ dir: "verbs", scope: "plugin" }],
  },
  rules: [rules],
};

describe("isLoadable", () => {
  test("a skill is its marker file at any depth; the rest of a folder is not", () => {
    const folder = { dir: "skills", scope: "plugin" } as const;
    expect(isLoadable("skill", folder, `a/${SESSION_SKILL_FILE}`)).toBe(true);
    expect(isLoadable("skill", folder, "a/README.md")).toBe(false);
  });

  test("a rules folder read by another suffix refuses a plain .md, not a script", () => {
    expect(isLoadable("rule", rules, "a.mdc")).toBe(true);
    // Guards: a note in a `.mdc` folder judged as a rule the harness follows.
    expect(isRefusedMarkdown("rule", rules, "a.md")).toBe(true);
    expect(isRefusedMarkdown("rule", rules, "a.mdc")).toBe(false);
    expect(isRefusedMarkdown("rule", rules, "check.sh")).toBe(false);
  });
});

describe("entryNameIn", () => {
  const DEEP = { minDepth: 0, maxDepth: 2, skipHidden: true };
  const skills = { dir: "skills", scope: "plugin" } as const;
  const verbs = { dir: "verbs", scope: "plugin" } as const;

  test.each([
    { name: "one folder", rel: "a/SKILL.md", called: "a" },
    { name: "another file of the skill", rel: "a/README.md", called: null },
    { name: "one in a skill", rel: "a/examples/b/SKILL.md", called: null },
    { name: "the folder's own file", rel: "SKILL.md", called: null },
    { name: "a deeper look", rel: "a/b/SKILL.md", called: "b", at: DEEP },
    { name: "past it", rel: "a/b/c/SKILL.md", called: null, at: DEEP },
    { name: "and the own file", rel: "SKILL.md", called: "skills", at: DEEP },
  ])("a skill: $name", ({ rel, called, at }) => {
    const read = { kind: "skill", folder: skills } as const;
    expect(entryNameIn({ skillDiscovery: at }, read, rel)).toBe(called);
  });

  test.each([
    { kind: "agent", folder: agents, rel: "a/x.agent.md", called: "a:x" },
    // Guards: the shorter suffix cut off, which leaves `one.agent`.
    { kind: "agent", folder: agents, rel: "one.agent.md", called: "one" },
    { kind: "agent", folder: agents, rel: "two.md", called: "two" },
    { kind: "agent", folder: agents, rel: "x.sh", called: null },
    { kind: "command", folder: verbs, rel: "git/push.md", called: "push" },
    { kind: "rule", folder: rules, rel: "team/a.mdc", called: "a" },
    { kind: "rule", folder: rules, rel: "team/a.md", called: null },
  ] as const)("$rel in a folder of $kind files", ({ rel, called, ...read }) => {
    expect(entryNameIn(layout, read, rel)).toBe(called);
  });
});
