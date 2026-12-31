/**
 * Three lists may only become shorter, judged against the base branch's copy, as
 * `scripts/check-undecided-shrink.ts` does for its file: the facts about an
 * agent that say no source yet, held to the adapters by
 * `src/agent-facts.test.ts`; and the facts an agent has no answer about and the
 * optional fields none has to answer for, both held to their table by
 * `src/testing/stated-facts.test.ts`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import * as Schema from "effect/Schema";

import { addedFacts, OldFacts } from "./lib/old-facts.ts";

/** Each list, and what a new name on it needs instead. */
const LISTS = {
  "test/agent-facts/grandfathered.json": "a new fact needs evidence",
  "test/agent-facts/older-gaps.json":
    "each of the agents needs an answer in STATED_FACTS",
  "test/agent-facts/older-fields.json":
    "a new field needs a row in STATED_FACTS",
};
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(OldFacts));
const git = (...args: readonly string[]): string =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

const base = git(
  "merge-base",
  "HEAD",
  `origin/${process.env["GITHUB_BASE_REF"] || "main"}`,
);
for (const [file, needed] of Object.entries(LISTS)) {
  if (git("ls-tree", "--name-only", base, file) === "") {
    console.log(`⚠ old-facts-shrink: SKIPPED, the base has no ${file} yet`);
    continue;
  }
  const added = addedFacts(
    decode(git("show", `${base}:${file}`)),
    decode(readFileSync(file, "utf8")),
  );
  if (added.length === 0) {
    console.log(`✓ old-facts-shrink: no name joined ${file}`);
    continue;
  }
  console.error(
    `✗ old-facts-shrink: ${needed}, not a place on the old list: ${added.join(", ")}. How: docs/contributing/real-agent-tests.md`,
  );
  process.exitCode = 1;
}
