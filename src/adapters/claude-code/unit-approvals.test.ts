/**
 * The same table the real Claude Code is held to
 * (`./unit-approvals.binary.test.ts`), held to testbud: a unit is charged
 * exactly when what the program does unasked can read private data, take in
 * what an attacker wrote and send it out.
 */
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import * as Schema from "effect/Schema";
import { afterAll, describe, expect, it } from "vitest";

import { cleanupTmpDir } from "../../core/test-utils.js";
import { diskView } from "../../host/disk-view.io.js";
import type { PriceId } from "../../rules/prices.js";
import { reportDeductions } from "../../testing/graded.test-support.js";
import type { ScanReport } from "../../scan.js";
import { repoOnDisk } from "../../testing/shared-repo.test-support.js";
import { scanOne } from "../../testing/scan-one.test-support.js";
import { claudeCodeAdapter } from "./adapter.js";
import {
  APPROVALS,
  projectWith,
  type Ability,
} from "./unit-approvals.test-support.js";

const LEAK: PriceId = "trifecta-unit";

/** What the units that can leak cost the grade. */
const leakCost = (report: ScanReport): number =>
  reportDeductions(report).find((d) => d.id === LEAK)?.cost ?? 0;

/** The shell does all three on its own (`cat`, `curl` in, `curl` out). */
const leaks = (can: readonly Ability[]): boolean =>
  can.includes("shell") || (can.includes("read") && can.includes("fetch"));

describe("testbud charges a unit for what Claude Code runs unasked", () => {
  const dirs: string[] = [];
  afterAll(() => {
    dirs.forEach(cleanupTmpDir);
  });
  it.each(Object.entries(APPROVALS))("%s", (_, unit) => {
    const dir = repoOnDisk({ files: projectWith(unit) });
    dirs.push(dir);
    const report = scanOne(diskView(dir), claudeCodeAdapter);
    // Guards: a unit testbud did not read, which costs nothing whatever it holds.
    expect(report.skills.length + report.agents.length).toBe(1);
    // Guards: points for a unit that still asks, or none for one that does not.
    expect(leakCost(report) > 0).toBe(leaks(unit.unasked));
  });
});

/** The Safety state of one skill that approves these tools in advance. */
function skillApproving(tools: readonly string[]) {
  const frontmatter = `allowed-tools: ${tools.join(", ")}\n`;
  const dir = repoOnDisk({ files: projectWith({ frontmatter, unasked: [] }) });
  const report = scanOne(diskView(dir), claudeCodeAdapter);
  cleanupTmpDir(dir);
  const [found] = report.trifectaFindings;
  return {
    penalty: leakCost(report),
    fix: found?.finding.fix,
  };
}

describe("a charged skill is told to drop what it is charged for", () => {
  const narrow = ["Read", "Bash(git status:*)", "WebSearch"];
  it.each(["Bash", "WebFetch"])("%s among narrow approvals", (wide) => {
    // Guards: harmless approvals (`Bash(git status:*)`) named as the mistake.
    expect(skillApproving([...narrow, wide])).toMatchObject({
      fix: { kind: "drop-pre-approval", tools: [wide] },
    });
    // Guards: a fix that leaves the skill charged.
    expect(skillApproving([...narrow, wide]).penalty).toBeGreaterThan(0);
    expect(skillApproving(narrow).penalty).toBe(0);
  });
});

const ROOT = resolve(import.meta.dirname, "../../..");
const Groups = Schema.optional(
  Schema.Array(Schema.Struct({ names: Schema.Array(Schema.String) })),
);
const Report = Schema.Struct({
  score: Schema.Struct({
    categories: Schema.Array(
      Schema.Struct({
        key: Schema.String,
        score: Schema.NullOr(Schema.Number),
        groups: Groups,
        advisoryGroups: Groups,
      }),
    ),
  }),
});
const readReport = Schema.decodeUnknownSync(Schema.fromJsonString(Report));

/** The Safety ring the built `testbud audit` prints for one pinned repository. */
async function safetyOf(pinned: string) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      join(ROOT, "dist/cli.js"),
      ...["audit", "--json", `--harness=${claudeCodeAdapter.name}`],
      join(ROOT, "test/dogfood", pinned),
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const { categories } = readReport(stdout).score;
  const ring = categories.find((c) => c.key === "Safety");
  const names = (groups: (typeof categories)[number]["groups"] = []) =>
    groups.flatMap((g) => g.names);
  return {
    score: ring?.score,
    charged: names(ring?.groups),
    shown: names(ring?.advisoryGroups).length,
  };
}

/** Real repositories at a pinned commit: the skills each must lose points for. */
const PINNED: Readonly<Record<string, readonly string[]>> = {
  "superpowers@6fd4507": [],
  "oh-my-claudecode@deee3a4": [],
  "wshobson-accessibility@cf6059d": [],
  "trailofbits-skills-curated@6d05be4/plugins/openai-screenshot": [
    "openai-screenshot",
  ],
  "trailofbits-skills-curated@6d05be4/plugins/scv-scan": ["scv-scan"],
};

describe("the built audit on real repositories", () => {
  it.concurrent.each(Object.entries(PINNED))("%s", async (pinned, charged) => {
    const safety = await safetyOf(pinned);
    // Guards: a real repository charged for the harness's defaults, or a real
    // skill that approves the whole shell going free.
    expect(safety.charged).toEqual(charged);
    expect(safety.score === 100).toBe(charged.length === 0);
    // Guards: an uncharged unit that is not even listed.
    if (charged.length === 0) expect(safety.shown).toBeGreaterThan(0);
  });
});
