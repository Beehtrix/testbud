import { describe, expect, test } from "vitest";

import { filesElsewhere, inFolder, mayBeIn } from "./folder-writes.js";
import type { FolderWrites } from "./folder-writes.js";

describe("inFolder", () => {
  test.each([
    ["/a/b", "/a", true],
    ["/a", "/a", true],
    ["/a/..b", "/a", true],
    ["/ab", "/a", false],
    ["/", "/a", false],
  ])("%s in %s: %s", (path, dir, want) => {
    expect(inFolder(path, dir)).toBe(want);
  });
});

describe("mayBeIn", () => {
  test.each([
    ["a relative path names the start folder", "x.txt", false],
    ["an absolute path inside", "/cache/x.txt", true],
    ["an absolute path outside", "/other/x.txt", false],
    ["a pattern", /x/, true],
  ])("%s", (_what, want, answer) => {
    expect(mayBeIn(want, "/cache")).toBe(answer);
  });
});

test("only a listed folder has files", () => {
  const folders: readonly FolderWrites[] = [
    { kind: "watched", dir: "/a", files: ["/a/1"] },
    { kind: "unwatched", dir: "/b", why: "too many" },
  ];
  expect(filesElsewhere(folders)).toEqual(["/a/1"]);
});
