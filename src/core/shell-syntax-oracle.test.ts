/**
 * Real bash is the oracle for the one word reader ({@link readWord}): generated
 * words, mixing every way bash has to quote a letter, must reach a program as
 * exactly the text the reader says.
 *
 * All of them run in ONE bash process as arguments of a function that prints
 * what it got, so `printf` is the only thing that ever runs. Nothing that
 * depends on the run (an expansion, a glob, a brace, a tilde) is generated. The
 * seed is fixed, so a run is the same everywhere; to look further, set
 * `FUZZ_SEED` and `FUZZ_RUNS`.
 *
 * Integration tier: needs bash ≥ 4. Elsewhere it is skipped LOUDLY.
 */
import * as fc from "fast-check";
import { spawnSync } from "node:child_process";
import { describe, expect, test } from "vitest";

import { leafWords } from "./bash-effects.js";

const hasBash =
  spawnSync("bash", ["-c", "test ${BASH_VERSINFO[0]} -ge 4"]).status === 0;
if (!hasBash)
  console.warn("SKIPPED: the bash>=4 oracle for shell words is not installed");

const params = {
  seed: Number(process.env.FUZZ_SEED ?? 20261228),
  numRuns: Number(process.env.FUZZ_RUNS ?? 5000),
};

const oneOf = (chars: string) => fc.constantFrom(...Array.from(chars));
const text = (unit: fc.Arbitrary<string>) => fc.string({ unit, maxLength: 5 });

/** Printable ASCII, a tab, a newline and two characters of several bytes. */
const ANY =
  Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("") +
  "\t\né漢";
const except = (chars: string) =>
  oneOf(
    Array.from(ANY)
      .filter((c) => !chars.includes(c))
      .join(""),
  );

const digits = (of: string, maxLength: number) =>
  fc.string({ unit: oneOf(of), minLength: 1, maxLength });
const hex = (maxLength: number) => digits("0123456789abcdefABCDEF", maxLength);

/** A code point UTF-8 can hold, in hex: bash has its own bytes for the rest. */
const codePoint = (max: number) =>
  fc
    .integer({ min: 0, max })
    .filter((n) => n < 0xd800 || n > 0xdfff)
    .map((n) => n.toString(16));

const ansiEscape = fc.oneof(
  except("'").map((c) => `\\${c}`),
  fc.constant("\\'"),
  digits("01234567", 3).map((n) => `\\${n}`),
  hex(2).map((n) => `\\x${n}`),
  hex(4).map((n) => `\\x{${n}}`),
  digits("0123456789", 2).map((n) => `\\u${n}`),
  codePoint(0xffff).map((n) => `\\u${n.padStart(4, "0")}`),
  codePoint(0x10ffff).map((n) => `\\U${n.padStart(8, "0")}`),
  except("'\\").map((c) => `\\c${c}`),
  fc.constant("\\c\\\\"),
);

const bare = text(oneOf("abfpsu-/.=:@,+%é")).filter((t) => t !== "");
const inDouble = text(
  fc.oneof(
    except('"$`\\'),
    except("").map((c) => `\\${c}`),
  ),
);

/** One piece of a word, in each of bash's quoting styles, the empty one too. */
const piece = fc.oneof(
  bare,
  except("").map((c) => `\\${c}`),
  text(except("'")).map((t) => `'${t}'`),
  inDouble.map((t) => `"${t}"`),
  inDouble.map((t) => `$"${t}"`),
  text(fc.oneof(except("'\\"), ansiEscape)).map((t) => `$'${t}'`),
);
const word = fc
  .array(piece, { minLength: 1, maxLength: 4 })
  .map((pieces) => pieces.join(""));
const args = fc
  .array(word, { minLength: 1, maxLength: 3 })
  .map((words) => words.join(" "));

/** What bash hands a program for each line of arguments. */
function readByBash(lines: readonly string[]): readonly (readonly string[])[] {
  // An argument cannot hold a NUL, so `count NUL arg NUL …` is unambiguous.
  const script = [
    String.raw`p() { printf '%s\0' "$#" "$@"; }`,
    ...lines.map((line) => `p ${line}`),
  ].join("\n");
  const locale = process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8";
  const run = spawnSync("bash", ["--norc", "--noprofile"], {
    input: script,
    encoding: "utf8",
    env: { PATH: process.env.PATH, LC_ALL: locale },
    maxBuffer: 1e9,
  });
  expect(run.stderr).toBe("");
  return records(run.stdout.split("\0").slice(0, -1));
}

function records(fields: readonly string[]): readonly (readonly string[])[] {
  const starts = fields.reduce<readonly number[]>(
    (at, field, i) =>
      i === (at.at(-1) ?? 0) ? at.concat(i + 1 + Number(field)) : at,
    [0],
  );
  return starts
    .slice(0, -1)
    .map((from, i) => fields.slice(from + 1, starts[i + 1]));
}

/** What the gates read in each line, in one spelling of a word. */
const readByUs = (
  lines: readonly string[],
  spelling: "value" | "written",
): readonly (readonly string[])[] =>
  lines.map((line) =>
    leafWords(`p ${line}`).flatMap((words) =>
      words.slice(1).map((w) => w[spelling]),
    ),
  );

const differences = (
  lines: readonly string[],
  ours: readonly (readonly string[])[],
) => {
  const bash = readByBash(lines);
  expect(bash).toHaveLength(lines.length);
  return lines
    .map((line, i) => ({ line, bash: bash[i], ours: ours[i] }))
    .filter((r) => JSON.stringify(r.bash) !== JSON.stringify(r.ours));
};

describe.skipIf(!hasBash)("a shell word, read as real bash reads it", () => {
  test("every generated word has the text bash passes on", async () => {
    const lines = await fc.sample(args, params);
    // Guards: a gate compares the words the program will really be given.
    expect(differences(lines, readByUs(lines, "value")).slice(0, 5)).toEqual(
      [],
    );
  });

  test("the oracle can fail: a reader that keeps backslashes is caught", async () => {
    const lines = await fc.sample(args, { ...params, numRuns: 200 });
    // Guards: a comparison that never differs would prove nothing.
    expect(differences(lines, readByUs(lines, "written"))).not.toEqual([]);
  });
});
