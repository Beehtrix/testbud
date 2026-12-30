/**
 * Does the real `audit` command charge a repository for what is in it, and does
 * it say so? One row is one repository, clean but for the thing it is about, so
 * a grade under 100 is a charge for that thing.
 */
import { join } from "node:path";

import * as Schema from "effect/Schema";
import { expect } from "vitest";

import { runCliInProcess } from "../host/cli-in-process.io.js";
import { layDown } from "./mcp-repositories.test-support.js";

export interface ChargeCase {
  readonly files: Readonly<Record<string, string>>;
  /** The folder of the repository to audit; all of it when left out. */
  readonly folder?: string;
  /** Whether the grade drops. */
  readonly charged: boolean;
  /** A fact the report states: a name or a path, never a sentence, and one no folder of the test holds. */
  readonly says?: string;
}

const Report = Schema.Struct({
  score: Schema.Struct({ overall: Schema.Number }),
});
const readReport = Schema.decodeUnknownSync(Schema.fromJsonString(Report));

/** Audits the repository of one row, laid down at `at`, as `harness`. */
export async function expectCharge(
  { files, charged, says = "", folder = "" }: ChargeCase,
  { at, harness }: { readonly at: string; readonly harness: string },
): Promise<void> {
  const repo = join(at, "repo");
  // A repository's root, as a harness finds it.
  layDown(repo, { ".git/HEAD": "ref: refs/heads/main\n", ...files });
  const run = (...flags: readonly string[]) =>
    runCliInProcess(
      ["audit", join(repo, folder), `--harness=${harness}`, ...flags],
      {},
    );
  const graded = await run("--json");
  const read = await run("--verbose", "--no-interactive", `--out=${at}/out`);
  expect({
    charged: readReport(graded.stdout).score.overall < 100,
    says: read.stdout.includes(says),
  }).toEqual({ charged, says: true });
}
