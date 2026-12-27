/**
 * Every labelled case (`test/labelled/*.yml`), through `lint --json` with the
 * experimental rules on. What a case is and when it fails:
 * `./testing/labelled-case.test-support.ts`.
 */
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import * as Schema from "effect/Schema";
import { afterEach, describe, expect, it } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "./core/test-utils.js";
import { runCliInProcess } from "./host/cli-in-process.io.js";
import {
  parseCase,
  problemsOf,
  type LabelledCase,
} from "./testing/labelled-case.test-support.js";

const CASES_DIR = join(import.meta.dirname, "..", "test", "labelled");
const CASES = readdirSync(CASES_DIR).filter((f) => f.endsWith(".yml"));

const LintJson = Schema.fromJsonString(
  Schema.Struct({
    findings: Schema.Array(
      Schema.Struct({ rule: Schema.String, message: Schema.String }),
    ),
  }),
);

let dir = "";
afterEach(() => {
  cleanupTmpDir(dir);
});

/** The case's repository on disk, its links relative as git stores them. */
function build(c: LabelledCase): string {
  dir = makeTmpDir("labelled");
  const at = (rel: string): string => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    return join(dir, rel);
  };
  for (const [rel, text] of Object.entries(c.files))
    writeFileSync(at(rel), text);
  for (const [from, to] of Object.entries(c.links ?? {}))
    symlinkSync(relative(dirname(from), to), at(from));
  return join(dir, c.runIn ?? "");
}

describe("labelled cases", () => {
  it.each(CASES)("%s", async (file) => {
    const c = parseCase(readFileSync(join(CASES_DIR, file), "utf-8"));
    const run = await runCliInProcess(
      ["lint", "--json", "--preset=experimental", `--harness=${c.harness}`],
      { cwd: build(c) },
    );
    const { findings } = Schema.decodeUnknownSync(LintJson)(run.stdout);
    expect(problemsOf(c, findings), basename(file)).toEqual([]);
  });
});
