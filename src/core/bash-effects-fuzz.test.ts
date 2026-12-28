/**
 * Fuzz tests of the shell reader every Bash gate decides on: thousands of
 * generated commands instead of the ones we thought of. The seed is fixed, so
 * a run is the same everywhere and never fails by chance; to look further, set
 * `FUZZ_SEED` and `FUZZ_RUNS`.
 */
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { leafCommandsNormalized, readShell } from "./bash-effects.js";

const params = {
  seed: Number(process.env.FUZZ_SEED ?? 20261228),
  numRuns: Number(process.env.FUZZ_RUNS ?? 1000),
};

/** A word single quotes hand on unchanged. */
const word = fc
  .string({ unit: "grapheme-ascii", minLength: 1, maxLength: 20 })
  .filter((w) => !w.includes("'"));
const argvs = (command: string) =>
  leafCommandsNormalized(command).map((leaf) => leaf.argv);
const quoted = (w: string): string => `'${w}'`;

/** Pieces of real shell syntax in any order: mostly broken, often nearly valid. */
const soup = fc
  .array(
    fc.oneof(
      word,
      fc.constantFrom(
        ..."; && || | & $( ` ' \" { } ( ) < > >> <<EOF \\ \n $X ${X} -c -- bash eval env git push if then fi do done".split(
          " ",
        ),
      ),
    ),
    { maxLength: 25 },
  )
  .chain((parts) =>
    fc.constantFrom("", " ").map((between) => parts.join(between)),
  );

/** A word double quotes hand on unchanged too. */
const plain = word.filter((w) => !/["$`!]|\\(?:\\|$)/.test(w));

/** Where a command can stand: after, before or inside something else. */
const around = fc.constantFrom<readonly [string, string]>(
  ["", ""],
  ["true; ", ""],
  ["cd /tmp && ", ""],
  ["false || ", " | cat"],
  ["(", ")"],
  ["{ ", "; }"],
  ["echo $(", ")"],
  ["if true; then ", "; fi"],
  ["X=1 ", " > /dev/null"],
);

describe("the shell reader, fuzzed", () => {
  test("no text makes it throw", async () => {
    // Guards: a gate that crashes on a command cannot refuse it.
    await fc.assert(
      fc.property(soup, (command) => {
        expect(readShell(command).inner).toBeInstanceOf(Array);
      }),
      params,
    );
  });

  test("a quoted word is read back as it was written", async () => {
    await fc.assert(
      fc.property(fc.array(word, { maxLength: 6 }), (args) => {
        // Guards: a gate compares the words the shell will really pass on.
        expect(argvs(["git", ...args.map(quoted)].join(" "))).toEqual([
          ["git", ...args],
        ]);
      }),
      params,
    );
  });

  test("a command is seen wherever it stands, and inside bash -c", async () => {
    await fc.assert(
      fc.property(around, fc.boolean(), plain, ([before, after], nested, w) => {
        const run = nested ? `bash -c 'git push "${w}"'` : `git push '${w}'`;
        const { effects, hidden } = readShell(before + run + after);
        // Guards: wrapping a command never hides it from the gate.
        expect(hidden).toEqual([]);
        expect(JSON.stringify(effects)).toContain(
          JSON.stringify(["git", "push", w]).slice(1, -1),
        );
      }),
      params,
    );
  });
});
