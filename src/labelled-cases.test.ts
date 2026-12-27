/**
 * LABELLED CASES: small made-up repositories in `test/labelled/*.yml`, each with
 * the list of what `lint` says about it. A false positive that was fixed is not
 * on the list, so it cannot come back.
 *
 * A case does not prove a rule precise: its author chose it. See
 * `docs/contributing/rules.md#measured-before-it-counts`.
 */
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import * as Schema from "effect/Schema";
import { load } from "js-yaml";
import { identity, sortBy } from "remeda";
import { afterEach, describe, expect, it } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "./core/test-utils.js";
import { runCliInProcess } from "./host/cli-in-process.io.js";

/** What one rule says about a case; each entry is a part of one finding's message. */
const RuleFindings = Schema.Struct({
  /** Real defects. Never empty: a rule that is off is silent on mistakes too. */
  right: Schema.NonEmptyArray(Schema.String),
  /** Mistakes the rule makes today → the issue that will fix each. */
  wrong: Schema.optional(Schema.Record(Schema.String, Schema.Int)),
});

const Case = Schema.Struct({
  about: Schema.String,
  harness: Schema.String,
  /** The folder `lint` runs in, when it is not the case's root. */
  runIn: Schema.optional(Schema.String),
  files: Schema.Record(Schema.String, Schema.String),
  /** Symbolic links: the link's path → its target, both from the case's root. */
  links: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  rules: Schema.Record(Schema.String, RuleFindings).check(
    Schema.isMinProperties(1),
  ),
});

const Finding = Schema.Struct({ rule: Schema.String, message: Schema.String });
const LintJson = Schema.fromJsonString(
  Schema.Struct({ findings: Schema.Array(Finding) }),
);

const CASES_DIR = join(import.meta.dirname, "..", "test", "labelled");

const readCase = (file: string): typeof Case.Type =>
  Schema.decodeUnknownSync(Case)(
    load(readFileSync(join(CASES_DIR, file), "utf-8")),
    { onExcessProperty: "error" },
  );

let dir = "";
afterEach(() => {
  cleanupTmpDir(dir);
});

/** Writes the case's repository to disk and returns the folder to lint. */
function build(c: typeof Case.Type): string {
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

/** The finding as the case lists it, or its whole message when it is not listed. */
const asListed = (
  { message }: typeof Finding.Type,
  listed: readonly string[],
): string => listed.find((part) => message.includes(part)) ?? message;

describe("labelled cases", () => {
  it.each(readdirSync(CASES_DIR))("%s", async (file) => {
    const c = readCase(file);
    const { stdout } = await runCliInProcess(
      ["lint", "--json", "--preset=experimental", `--harness=${c.harness}`],
      { cwd: build(c) },
    );
    const { findings } = Schema.decodeUnknownSync(LintJson)(stdout);

    for (const [rule, { right, wrong = {} }] of Object.entries(c.rules)) {
      const listed = [...right, ...Object.keys(wrong)];
      const said = findings
        .filter((f) => f.rule === rule)
        .map((f) => asListed(f, listed));
      expect(sortBy(said, identity()), rule).toEqual(
        sortBy(listed, identity()),
      );
    }
  });
});
