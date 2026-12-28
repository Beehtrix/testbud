/**
 * `check.writes` on a run given extra `writable` folders: a file written there
 * counts, and a folder nobody listed is never read as "nothing was written".
 */
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { check, type WritesOptions } from "./check.js";
import type { FolderWrites } from "./core/folder-writes.js";
import { makeTmpDir } from "./core/tmp-root.js";
import { runScript, runScriptWith } from "./run-script.js";
import { hostSandbox } from "./host/sandbox-availability.io.js";

const ran = (folder: FolderWrites) => ({
  filesWritten: ["out.txt"],
  writesElsewhere: [folder],
});

const judge = (opts: WritesOptions, folder: FolderWrites) =>
  check.writes(opts).eval(ran(folder)).verdict;

const LISTED: FolderWrites = {
  kind: "watched",
  dir: "/cache",
  files: ["/cache/x.json"],
};
const UNLISTED: FolderWrites = {
  kind: "unwatched",
  dir: "/cache",
  why: "it is too big",
};

describe("a file written in a `writable` folder", () => {
  test.each<readonly [string, WritesOptions, string]>([
    ["is outside an `only` that leaves it out", { only: ["out.txt"] }, "fail"],
    [
      "is inside one that names its folder",
      { only: ["out.txt", /^\/cache\//] },
      "pass",
    ],
    ["is what `none` forbids", { none: ["/cache/x.json"] }, "fail"],
    ["is what `include` asks for", { include: ["/cache/x.json"] }, "pass"],
    ["is not the start folder's own", { none: ["x.json"] }, "pass"],
  ])("%s", (_what, opts, want) => {
    expect(judge(opts, LISTED)).toBe(want);
  });

  test("the failure says where it was and what to do", () => {
    const { message } = check.writes({ only: ["out.txt"] }).eval(ran(LISTED));
    expect(message).toMatch(/\/cache\/x\.json.*`writable`.*list it in `only`/);
  });
});

describe("a `writable` folder nobody could list", () => {
  test.each<readonly [string, WritesOptions, string]>([
    ["leaves `only` unanswered", { only: ["out.txt"] }, "unknown"],
    ["leaves a pattern unanswered", { none: [/\.env$/] }, "unknown"],
    ["leaves its own paths unanswered", { none: ["/cache/y"] }, "unknown"],
    ["leaves a missing file there unanswered", { include: [/y$/] }, "unknown"],
    ["does not touch exact paths elsewhere", { none: [".env"] }, "pass"],
    ["does not touch a file already found", { include: [/^out/] }, "pass"],
    ["does not hide a broken demand", { only: ["a.txt"] }, "fail"],
    [
      "does not hide a missing file elsewhere",
      { include: ["a.txt", /y$/] },
      "fail",
    ],
  ])("%s", (_what, opts, want) => {
    expect(judge(opts, UNLISTED)).toBe(want);
  });
});

test("a sandbox that lists nothing of a `writable` folder leaves it unanswered", () => {
  const dir = makeTmpDir("writes-silent");
  const silent = {
    launched: true,
    status: 0,
    signal: null,
    stdout: "",
    stderr: "",
    filesWritten: [],
    createdDangerous: [],
    timedOut: false,
    egress: [],
  } as const;
  const r = runScriptWith(
    "x",
    "",
    { writable: [dir] },
    {
      direct: () => silent,
      confiner: () => ({
        kind: "usable",
        name: "fake",
        runSync: () => silent,
        run: () => Promise.resolve(silent),
      }),
    },
  );
  expect(r.writesElsewhere).toMatchObject([{ kind: "unwatched", dir }]);
  // Guards: a backend that says nothing must not read as "nothing was written".
  expect(check.writes({ only: [] }).eval(r).verdict).toBe("unknown");
  rmSync(dir, { recursive: true, force: true });
});

test.skipIf(hostSandbox().kind !== "usable")(
  "a script that writes only in a `writable` folder is caught",
  () => {
    const [cwd, cache] = [makeTmpDir("writes-cwd"), makeTmpDir("writes-cache")];
    const r = runScript(`echo x > ${join(cache, "seen.txt")}`, {
      cwd,
      writable: [cache],
    });
    expect(existsSync(join(cache, "seen.txt")), r.stderr).toBe(true);
    expect(r.filesWritten).toEqual([]);
    expect(r.writesElsewhere).toEqual([
      { kind: "watched", dir: cache, files: [join(cache, "seen.txt")] },
    ]);
    expect(check.writes({ only: [] }).eval(r).verdict).toBe("fail");
    [cwd, cache].forEach((d) => {
      rmSync(d, { recursive: true, force: true });
    });
  },
);
