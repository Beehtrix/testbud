/**
 * The safety guide says `testbud audit --json` starts no program, opens no
 * connection and writes no file. This asks the kernel: `strace` records every
 * such call of a real run over a real plugin, once per harness.
 *
 * Linux only, because `strace` is.
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ADAPTERS } from "./adapter-registry.js";
import { projectHome } from "./core/layout-lists.js";
import { cleanupTmpDir, makeTmpDir, REPO_ROOT } from "./core/test-utils.js";

const CALLS =
  "execve,execveat,connect,sendto,open,openat,openat2,creat,mkdir,mkdirat,rename,renameat,renameat2,unlink,unlinkat,rmdir,link,linkat,symlink,symlinkat,truncate";

/** Calls that start a program, reach a network, or change the disk. */
const START = /\bexecve(at)?\(/;
const REACH = /\b(connect|sendto)\(.*sa_family=AF_INET/;
const WRITE =
  /O_(WRONLY|RDWR|CREAT)|\b(creat|mkdir|rename|unlink|rmdir|link|symlink|truncate)(at2?)?\(/;

let dir: string;

beforeAll(() => {
  dir = makeTmpDir();
  const plugin = join(REPO_ROOT, "test/dogfood/superpowers@6fd4507");
  // Its skills where each harness looks for a project's own.
  for (const { name, layout } of ADAPTERS) {
    const home = projectHome(layout, "skill");
    if (home === undefined)
      throw new Error(`${name} has no skills directory`);
    cpSync(join(plugin, "skills"), join(dir, "repo", home), {
      recursive: true,
    });
  }
});

afterAll(() => {
  cleanupTmpDir(dir);
});

/** What `node <args>` asked the kernel for, its own start left out. */
function traced(args: readonly string[]) {
  const log = join(dir, "calls.txt");
  const run = spawnSync(
    "strace",
    ["-f", "-qq", "-e", `trace=${CALLS}`, "-o", log, process.execPath, ...args],
    { cwd: join(dir, "repo"), encoding: "utf-8" },
  );
  expect(run.error, "strace is not installed").toBeUndefined();
  const [, ...calls] = readFileSync(log, "utf-8").split("\n");
  // Opening the terminal or /dev/null for writing changes no file.
  const real = calls.filter((c) => !c.includes('"/dev/'));
  return {
    status: run.status,
    stdout: run.stdout,
    started: real.filter((c) => START.test(c)),
    reached: real.filter((c) => REACH.test(c)),
    written: real.filter((c) => WRITE.test(c)),
  };
}

describe.skipIf(process.platform !== "linux")("what the kernel saw", () => {
  test("the recorder sees a program, a connection and a write", () => {
    const seen = traced([
      "-e",
      `require("node:child_process").spawnSync("true");
       require("node:fs").writeFileSync("w", "");
       require("node:net").connect(9, "127.0.0.1").on("error", () => {});`,
    ]);
    // Guards: a recorder that sees nothing would pass the test below.
    expect(seen.started).not.toEqual([]);
    expect(seen.reached).not.toEqual([]);
    expect(seen.written).not.toEqual([]);
  });

  test.each(ADAPTERS.map((a) => a.name))(
    "audit --json for %s starts nothing, reaches nothing and writes nothing",
    (name) => {
      const seen = traced([
        join(REPO_ROOT, "dist/cli.js"),
        "audit",
        "--json",
        `--harness=${name}`,
      ]);
      // Guards: the audit really ran, so "nothing" is about a real audit.
      expect(seen.status, seen.stdout.slice(0, 500)).toBe(0);
      expect(seen.stdout).toMatch(/"grade": "[A-F]"/);
      // Guards: the three promises of docs/guides/is-testbud-safe.md.
      expect(seen.started).toEqual([]);
      expect(seen.reached).toEqual([]);
      expect(seen.written).toEqual([]);
    },
  );
});
