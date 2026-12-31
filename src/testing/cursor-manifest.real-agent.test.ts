/**
 * Cursor refuses no plugin for its manifest, unlike Claude Code, Codex and
 * Copilot (#1747), so its adapter says `"refuses-none"` in `experimental_readManifest`.
 * Of the 17 manifests tried by hand on cursor-agent 2026.12.23-045d656, these are
 * the ones another agent refuses, and one that shows a plugin's skill can be
 * missing from the answer.
 */
import { realpathSync } from "node:fs";
import { join } from "node:path";

import { keys } from "remeda";
import { afterAll, describe, expect } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../core/test-utils.js";
import { programOf } from "./agent-programs.test-support.js";
import { testOnAgent } from "./binaries.test-support.js";
import { cursorOffers } from "./cursor-offered-skills.test-support.js";
import { cursorPrototype } from "./cursor-prototype.test-support.js";
import { layDown } from "./mcp-repositories.test-support.js";

// The program reports real paths, and a Mac's temp folder is a link.
const tmp = realpathSync(makeTmpDir("cursor-manifest"));
afterAll(() => {
  cleanupTmpDir(tmp);
});

const SKILL = "own-skill";
/** Each manifest, and whether the plugin's one skill loads. */
const LOADS = {
  '{"name":"p"': true,
  '{"name":"p",}': true,
  '{"name":"a b"}': true,
  '{"name":"p","version":3}': true,
  '{"name":"p","skills":3}': true,
  '{"name":"p","skills":"./gone"}': false,
};

/** Whether the skill of a plugin with this manifest reaches the agent. */
async function skillLoads(manifest: string, at: string): Promise<boolean> {
  const [cwd, home, plugin] = [
    join(at, "repo"),
    join(at, "home"),
    join(at, "plugin"),
  ];
  const files = { "README.md": "" };
  layDown(cwd, files);
  layDown(plugin, {
    ".cursor-plugin/plugin.json": manifest,
    [`skills/${SKILL}/SKILL.md`]: `---\nname: ${SKILL}\ndescription: Use for own\n---\nBody\n`,
  });
  const offered = await cursorOffers({ cwd, home, plugin, files });
  return offered.includes(SKILL);
}

describe("a plugin manifest another agent refuses", () => {
  testOnAgent(programOf(cursorPrototype))(
    "still loads on cursor",
    async () => {
      const answers = await Promise.all(
        keys(LOADS).map(async (manifest, at) => [
          manifest,
          await skillLoads(manifest, join(tmp, String(at))),
        ]),
      );
      expect(Object.fromEntries(answers)).toEqual(LOADS);
    },
    120_000,
  );
});
