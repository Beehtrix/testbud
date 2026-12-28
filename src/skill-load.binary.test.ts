/**
 * What each harness is said to do with a skill that lacks a header or a
 * description, held to the real program.
 *
 * WHY IT EXISTS. `audit` takes points and caps the grade for a skill the
 * harness leaves out, so saying it of a skill the program lists is the worst
 * thing this rule can do (testbud#1600). This test writes each file of
 * `testing/skill-lacks.test-support.ts`, starts the program there, and compares
 * the skills it offers the model with the ones testbud calls left out.
 *
 * WHEN IT FAILS, the dialect's `experimental_skillLoad` is wrong or stale: fix
 * that, not the expectation.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import {
  difference,
  entries,
  intersection,
  keys,
  mapKeys,
  mapValues,
  pickBy,
} from "remeda";
import { afterAll, describe, expect } from "vitest";

/* eslint-disable local/no-harness-names -- a harness is asked in its own words, by the probe in its own folder; `suite` below fails to compile until a new harness has one */
import { claudeOffers } from "./adapters/claude-code/offered-skills.test-support.js";
import { codexOffers } from "./adapters/codex/loaded-session.test-support.js";
import { cursorOffers } from "./testing/cursor-offered-skills.test-support.js";
import { cursorPrototype } from "./testing/cursor-prototype.test-support.js";
/* eslint-enable local/no-harness-names */
import type { HarnessAdapter } from "./core/adapter.js";
import type { TestableAdapter } from "./core/harness-test-spec.js";
import { foldersOf } from "./core/layout-lists.js";
import { cleanupTmpDir, makeTmpDir } from "./core/test-utils.js";
import { diskView } from "./host/disk-view.io.js";
import { testWithBinary } from "./testing/binaries.test-support.js";
import { suite } from "./testing/harnesses.test-support.js";
import type { SkillOffer } from "./testing/loaded-session.test-support.js";
import { scanOne } from "./testing/scan-one.test-support.js";
import {
  SKILL_FILES,
  type SkillFile,
} from "./testing/skill-lacks.test-support.js";

// The program reports real paths, and a Mac's temp folder is a link.
const tmp = realpathSync(makeTmpDir("skill-load"));
afterAll(() => {
  cleanupTmpDir(tmp);
});

const FILES: Readonly<Record<string, SkillFile>> = SKILL_FILES;

/** Every file, in the harness's own folder of skills. */
const filesFor = ({
  layout,
}: HarnessAdapter): Readonly<Record<string, string>> => {
  const folder = foldersOf(layout, "skill", "project")[0]?.dir ?? "";
  return mapKeys(
    mapValues(FILES, (f) => f.text),
    (skill) => `${folder}/${skill}/SKILL.md`,
  );
};

function repoOf(name: string, files: Readonly<Record<string, string>>): string {
  const repo = join(tmp, name);
  for (const [path, text] of entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  execFileSync("git", ["init", "--quiet", repo]);
  return repo;
}

/** The skills testbud says the harness leaves out, by the name of their folder. */
const saidLeftOut = (
  adapter: HarnessAdapter,
  repo: string,
): readonly string[] =>
  scanOne(diskView(repo), adapter)
    .skills.filter((s) => s.leftOut !== null)
    .map((s) => basename(dirname(s.path)));

const JUDGED = keys(pickBy(FILES, (f) => f.lacks !== "not-judged"));

const agrees = (
  adapter: HarnessAdapter,
  binary: string,
  offer: SkillOffer,
): void => {
  testWithBinary(binary)(
    "is left out exactly where testbud says so",
    async () => {
      const files = filesFor(adapter);
      const cwd = repoOf(adapter.name, files);
      const home = join(tmp, "home", adapter.name);
      const offered = await offer({ cwd, home, files });
      const said = saidLeftOut(adapter, cwd);
      // THE CONTROL: a program that offered nothing would agree with any claim.
      expect(offered).toContain("whole");
      // Guards (P0): a skill the model is offered, charged as one left out.
      expect(intersection(offered, said)).toEqual([]);
      // Guards: a skill the program leaves out, passed as healthy.
      expect(difference(JUDGED, offered)).toEqual(intersection(JUDGED, said));
    },
    60_000,
  );
};

const agreesWith =
  (offer: SkillOffer) =>
  (adapter: TestableAdapter): void => {
    agrees(adapter, adapter.runtime.agentBinary, offer);
  };

/* eslint-disable local/no-harness-names -- the probes imported above */
suite("a skill that lacks a header or a description", {
  "claude-code": agreesWith(claudeOffers),
  codex: agreesWith(codexOffers),
});

// Not registered, so in no suite: the nightly job installs it, and elsewhere
// the test says by name that it did not run.
describe("a skill that lacks a header or a description [cursor prototype]", () => {
  agrees(cursorPrototype, "cursor-agent", cursorOffers);
});
/* eslint-enable local/no-harness-names */
