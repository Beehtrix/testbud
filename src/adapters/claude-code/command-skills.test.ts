/** The files of a commands folder, by what a session makes of each. */
import { expect, it } from "vitest";

import { inCommands } from "./command-skills.js";

it("makes the outermost folder with a SKILL.md one entry, and the rest its material", () => {
  const at = inCommands([
    "commands/a.md",
    "commands/b/SKILL.md",
    "commands/b/mate.md",
    "commands/b/deep/SKILL.md",
    "commands/bee.md",
  ]);
  // Guards (#1736): a skill's material offered as commands.
  expect(at.files).toEqual(["commands/a.md", "commands/bee.md"]);
  expect(at.folders).toEqual(["commands/b/SKILL.md"]);
});

it("leaves a SKILL.md the manifest names itself a command", () => {
  const own = "s/SKILL.md";
  expect(inCommands([own], [own])).toEqual({ folders: [], files: [own] });
});
