/**
 * e2e tier: the REAL global skills install for Codex, through Codex's own
 * plugin commands, against the public GitHub repository.
 *
 * The unit tests beside `./install.ts` assert WHICH commands we run. This proves
 * they install the release they name, and that running them again upgrades.
 *
 * It needs `codex` and the network, so it skips (loudly) without them. Codex
 * keeps everything under `CODEX_HOME`, here a throwaway folder.
 */
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { codexInstall } from "./install.js";
import { SHIPPED_SKILLS } from "../../setup-plan.js";

const quiet = (cmd: string, args: readonly string[]): boolean =>
  spawnSync(cmd, args, { stdio: "ignore", timeout: 60000 }).status === 0;

const ready =
  quiet("codex", ["plugin", "--help"]) &&
  quiet("git", ["ls-remote", "https://github.com/zernie/testbud", "HEAD"]);

/** Where this Codex keeps an installed plugin whose manifest has no version. */
const INSTALLED = "plugins/cache/testbud/testbud/1.0.0";

describe.skipIf(!ready)("the planned Codex install, run for real", () => {
  let home = "";
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "testbud-codex-home-"));
  });
  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  /** Runs what `testbud init` of `version` would run. */
  const install = (version: string): void => {
    const plugin = codexInstall.installPlugin?.({
      repository: "zernie/testbud",
      tag: `v${version}`,
      folders: [".claude-plugin", "skills", "hooks"],
    });
    for (const cmd of plugin?.commands ?? []) {
      const env = { ...process.env, CODEX_HOME: home };
      const ran = spawnSync(cmd, { shell: true, cwd: home, env });
      expect(`${String(ran.status)} ${String(ran.stderr)}`).toMatch(/^0 /);
    }
  };
  const skill = (name: string): string =>
    join(home, INSTALLED, "skills", name, "SKILL.md");

  test("every shipped skill is installed, and a newer testbud replaces them", () => {
    install("83.0.0");
    const missing = SHIPPED_SKILLS.filter((s) => !existsSync(skill(s)));
    expect(missing).toEqual([]);
    const all = (): string =>
      SHIPPED_SKILLS.map((s) => readFileSync(skill(s), "utf-8")).join("");
    const before = all();
    install("83.0.0"); // the same release again changes nothing
    expect(all()).toBe(before);
    // Guards: Codex refuses a marketplace it has at another tag, which left
    // the old skills in place.
    install("83.8.20");
    expect(all()).not.toBe(before);
  }, 120000);
});
