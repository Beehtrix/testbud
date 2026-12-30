/** Which folders of a manifest folder lose something, on a harness made up for it. */
import { describe, expect, it } from "vitest";

import { thirdHarness } from "../third-harness.test-support.js";
import type { PluginLayout } from "./layout.js";
import { strandedFolders, type ManifestFolder } from "./stranded-folders.js";

const layout: PluginLayout = {
  ...thirdHarness.layout,
  surfaces: {
    skill: [
      { dir: ".home/skills", scope: "project" },
      { dir: "skills", scope: "plugin" },
    ],
    agent: [{ dir: "agents", scope: "plugin" }],
    command: [{ dir: "commands", scope: "plugin" }],
  },
  hookFiles: [
    { kind: "file", path: "hooks/hooks.json", scope: "plugin" },
    { kind: "folder", dir: "more", suffix: ".json", scope: "plugin" },
    { kind: "file", path: ".home/hooks.json", scope: "project" },
  ],
};

const strandedOf = (
  files: readonly string[],
  more: Partial<ManifestFolder> = {},
): readonly string[] =>
  strandedFolders(layout, {
    dir: ".meta",
    files,
    loaded: [],
    pluginRoots: ["other"],
    ...more,
  });

const ONE_OF_EACH = [
  ".meta/skills/a/SKILL.md",
  ".meta/agents/a.md",
  ".meta/commands/a.md",
  ".meta/hooks/hooks.json",
  ".meta/more/a.json",
];

describe("strandedFolders", () => {
  it("names each folder with a file no session loads, once", () => {
    expect(strandedOf([...ONE_OF_EACH, ".meta/agents/b.md"])).toEqual([
      "skills",
      "agents",
      "commands",
      "hooks",
      "more",
    ]);
  });

  // Guards: a folder charged though nothing in it would load anywhere.
  it.each([
    ".meta/plugin.json",
    ".meta/skills/a/notes.md",
    ".meta/agents/README.txt",
    ".meta/hooks/run.sh",
    ".meta/more/run.sh",
    ".meta/.home/skills/a/SKILL.md",
    ".meta/.home/hooks.json",
    "skills/a/SKILL.md",
    ".metadata/skills/a/SKILL.md",
  ])("%s loses nothing", (file) => {
    expect(strandedOf([file])).toEqual([]);
  });

  it("leaves out what a session loads, and keeps its neighbour", () => {
    const files = [".meta/commands/a.md", ".meta/commands/b.md"];
    expect(strandedOf(files, { loaded: files })).toEqual([]);
    expect(strandedOf(files, { loaded: files.slice(1) })).toEqual(["commands"]);
  });

  it("finds nothing in a manifest folder that is itself a plugin's root", () => {
    expect(strandedOf(ONE_OF_EACH, { pluginRoots: [".meta"] })).toEqual([]);
  });

  it("finds nothing for a harness whose plugins have no folders and no hook files", () => {
    const bare = { ...layout, surfaces: {}, hookFiles: undefined };
    expect(
      strandedFolders(bare, {
        dir: ".meta",
        files: ONE_OF_EACH,
        loaded: [],
        pluginRoots: [],
      }),
    ).toEqual([]);
  });
});
