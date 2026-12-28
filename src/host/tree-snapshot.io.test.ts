import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, describe, expect, test } from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";
import { watchFolders } from "./tree-snapshot.io.js";

const root = makeTmpDir("tree-snapshot");
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A folder of its own for each test, holding `old.txt` and `sub/`. */
function folder(name: string): string {
  const dir = join(root, name);
  mkdirSync(join(dir, "sub"), { recursive: true });
  writeFileSync(join(dir, "old.txt"), "old");
  return dir;
}

describe("watchFolders", () => {
  test("lists what was created or changed, by absolute path", () => {
    const dir = folder("changed");
    const after = watchFolders([dir], { skip: [] });
    writeFileSync(join(dir, "old.txt"), "changed");
    writeFileSync(join(dir, "sub", "new.txt"), "new");
    expect(after()).toEqual([
      {
        kind: "watched",
        dir,
        files: [join(dir, "old.txt"), join(dir, "sub", "new.txt")],
      },
    ]);
  });

  test("a folder that is not there yet is listed once it is", () => {
    const dir = join(root, "later");
    const after = watchFolders([dir], { skip: [] });
    folder("later");
    expect(after()).toMatchObject([{ files: [join(dir, "old.txt")] }]);
  });

  test("a folder reached through a link keeps the name it was given", () => {
    // Guards: on macOS /tmp is a link, and `none: ["/tmp/x"]` must match it.
    const link = join(root, "link");
    symlinkSync(folder("linked"), link);
    const after = watchFolders([link], { skip: [] });
    writeFileSync(join(link, "new.txt"), "");
    expect(after()).toEqual([
      { kind: "watched", dir: link, files: [join(link, "new.txt")] },
    ]);
  });
});

describe("watchFolders leaves out and gives up", () => {
  test("what `filesWritten` reports is not listed twice", () => {
    const dir = folder("skips");
    const start = join(dir, "sub");
    const inside = join(start, "inside");
    const after = watchFolders([dir, inside], { skip: [start] });
    writeFileSync(join(start, "mine.txt"), "");
    writeFileSync(join(dir, "other.txt"), "");
    expect(after()).toEqual([
      { kind: "watched", dir, files: [join(dir, "other.txt")] },
    ]);
  });

  test("a folder given twice, or inside another, is listed once", () => {
    const dir = folder("nested");
    const after = watchFolders([join(dir, "sub"), dir, dir], { skip: [] });
    writeFileSync(join(dir, "sub", "a.txt"), "");
    expect(after()).toEqual([
      { kind: "watched", dir, files: [join(dir, "sub", "a.txt")] },
    ]);
  });

  test("a folder that is there and cannot be read says so", () => {
    // Guards: a folder that takes writes but refuses to be listed, read as
    // empty, so `only: []` passed. A link loop fails the same way for root.
    const loop = join(root, "loop");
    symlinkSync(loop, loop);
    const inside = join(loop, "in");
    expect(watchFolders([inside], { skip: [] })()).toEqual([
      {
        kind: "unwatched",
        dir: inside,
        why: `${inside} could not be read (ELOOP)`,
      },
    ]);
  });

  test("a folder over the limit says so, before the run or after it", () => {
    const before = folder("big");
    expect(watchFolders([before], { skip: [], max: 2 })()).toMatchObject([
      { kind: "unwatched", dir: before },
    ]);
    const grows = folder("grows");
    const after = watchFolders([grows], { skip: [], max: 3 });
    writeFileSync(join(grows, "one-more.txt"), "");
    expect(after()).toMatchObject([{ kind: "unwatched", dir: grows }]);
  });
});
