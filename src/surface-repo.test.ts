import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { diskView } from "./host/disk-view.io.js";
import { repoOf, withSeen } from "./surface-repo.js";
import { repoOnDisk } from "./testing/shared-repo.test-support.js";

const outer = repoOnDisk({
  files: { "secret.json": "{}", "far/x.json": "{}", "repo/.odd/a.json": "{}" },
  links: {
    "repo/.odd/out.json": "secret.json",
    "repo/.odd/up": "repo",
    "repo/.odd/far": "far",
    "repo/.odd/b.json": "repo/.odd/a.json",
  },
});
afterAll(() => {
  rmSync(outer, { recursive: true, force: true });
});

describe("what an adapter's own source may read", () => {
  const repo = repoOf({ view: diskView(join(outer, "repo")) });

  // Guards: an adapter reading a file the scanned repository does not hold.
  it.each([".odd/out.json", "../secret.json", ".odd/far/x.json"])(
    "%s is absent: it is outside the repository",
    (path) => {
      expect(repo.read(path)).toBeNull();
    },
  );

  // Guards: a link back up walked for ever.
  it("lists a folder without what links lead out to, or back up", () => {
    expect(repo.files(".odd")).toEqual([".odd/a.json", ".odd/b.json"]);
    expect(repo.files("..")).toEqual([]);
  });

  // Guards: a plugin behind a linked skill folder, taken for one that is not there.
  it("holds what the loader read through a link", () => {
    const seen = new Map([[".odd/far/x.json", "{1}"]]);
    const shown = withSeen(repo, seen);
    expect(shown.files(".odd")).toEqual([
      ".odd/a.json",
      ".odd/b.json",
      ".odd/far/x.json",
    ]);
    expect(shown.read(".odd/far/x.json")).toBe("{1}");
    expect(shown.read(".odd/out.json")).toBeNull();
  });
});
