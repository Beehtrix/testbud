/**
 * `dist/release.json` reaches the user: the build writes the checkout's commit
 * and the package ships the file. Without it `testbud init` still works, but
 * pins the moving `@v1` tag, and nothing else would say so.
 */
import { expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as Schema from "effect/Schema";

const ROOT = resolve(import.meta.dirname, "..");
const run = (command: string, args: readonly string[]): string =>
  execFileSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

const Packed = Schema.fromJsonString(
  Schema.Tuple([
    Schema.Struct({
      files: Schema.Array(Schema.Struct({ path: Schema.String })),
    }),
  ]),
);
const Release = Schema.fromJsonString(Schema.Struct({ commit: Schema.String }));

test("the package ships dist/release.json", () => {
  const [{ files }] = Schema.decodeUnknownSync(Packed)(
    run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"]),
  );
  // Guards: package.json `files` dropping it, or the build not writing it.
  expect(files.map((f) => f.path)).toContain("dist/release.json");
});

test("it names a commit of this repository", () => {
  const { commit } = Schema.decodeUnknownSync(Release)(
    readFileSync(resolve(ROOT, "dist/release.json"), "utf8"),
  );
  // Guards: a pin GitHub cannot resolve. Not HEAD: a local commit may be newer than the build.
  expect(run("git", ["cat-file", "-t", commit]).trim()).toBe("commit");
});
