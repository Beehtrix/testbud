/**
 * A ranked directory's own `.testbudrc.json`: every directory is scored at the
 * default settings, and one that turns a scored rule off is named beside the
 * ranking (testbud#1658). `audit` of that one directory honours its config, so
 * without the line the two grades would disagree and nobody would say why.
 */
import { describe, expect, it } from "vitest";
import * as Schema from "effect/Schema";
import { unique } from "remeda";

import type { HarnessAdapter } from "./core/adapter.js";
import { cleanupTmpDir } from "./core/test-utils.js";
import { runCliInProcess } from "./host/cli-in-process.io.js";
import { reportDeductions } from "./testing/graded.test-support.js";
import { sharedSuite } from "./testing/harnesses.test-support.js";
import {
  healthyRepo,
  PLANTS,
} from "./testing/planted-problems.test-support.js";
import {
  readBy,
  repoOnDisk,
  scanUnder,
} from "./testing/shared-repo.test-support.js";

const parseRanked = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      plugins: Schema.Array(
        Schema.Struct({
          dir: Schema.String,
          score: Schema.NullOr(Schema.Number),
          notCountedThere: Schema.optional(
            Schema.Array(
              Schema.Struct({ rule: Schema.String, findings: Schema.Number }),
            ),
          ),
        }),
      ),
    }),
  ),
);

/** One broken repository twice, the second with `config` of its own. */
function twice(adapter: HarnessAdapter, config: string) {
  const files = {
    ...healthyRepo(adapter),
    ...PLANTS["missing-hook"](adapter),
  };
  const plain = repoOnDisk({ files });
  const own = repoOnDisk({ files: { ...files, ".testbudrc.json": config } });
  return { plain, own };
}

/** The ranking of those two, in the format `flags` ask for. */
async function ranked(
  adapter: HarnessAdapter,
  config: string,
  ...flags: readonly string[]
) {
  const { plain, own } = twice(adapter, config);
  try {
    const { stdout, stderr } = await runCliInProcess(
      ["audit", plain, own, ...flags],
      { cwd: plain },
    );
    return { plain, own, stdout, stderr };
  } finally {
    [plain, own].forEach(cleanupTmpDir);
  }
}

/** The rule the plant is charged by. */
function chargedRule(adapter: HarnessAdapter): string {
  const { plain, own } = twice(adapter, "{}");
  const rows = reportDeductions(scanUnder(plain, [readBy(adapter)]));
  [plain, own].forEach(cleanupTmpDir);
  return unique(rows.flatMap((r) => r.found.map((f) => f.rule))).join();
}

sharedSuite("a ranked directory that turns a scored rule off", (adapter) => {
  const rule = chargedRule(adapter);
  const config = JSON.stringify({ rules: { [rule]: "off" } });

  // Guards: a repository ranked higher because it switched the check off.
  it("scores as if it were on, and its row says it is off there", async () => {
    const { plain, own, stdout } = await ranked(adapter, config, "--json");
    const { plugins } = parseRanked(stdout);
    const at = (dir: string) => plugins.find((p) => p.dir === dir);
    expect(at(own)?.score).toBeLessThan(100);
    expect(at(own)?.score).toBe(at(plain)?.score);
    expect(at(own)?.notCountedThere).toEqual([{ rule, findings: 1 }]);
    expect(at(plain)?.notCountedThere).toBeUndefined();
  });

  describe.each([[], ["--md"]])("printed %s", (...flags) => {
    it("names the rule under the ranking", async () => {
      const { stdout } = await ranked(adapter, config, ...flags);
      const after = stdout.split("own .testbudrc.json")[1] ?? "";
      expect(after.split("\n").slice(0, 2).join("\n")).toContain(`: ${rule}`);
    });
  });

  // Guards: one broken config stopping a ranking that does not need it.
  it("a config that does not load is said on stderr, and the row stays", async () => {
    const { own, stdout, stderr } = await ranked(adapter, "{", "--json");
    expect(parseRanked(stdout).plugins.map((p) => p.dir)).toContain(own);
    expect(stderr).toContain(own);
  });
});
