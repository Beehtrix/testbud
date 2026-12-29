/** The facts and commands a hook declares, read on this machine. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";
import {
  arm,
  cleanGitUser,
  plainGit,
  repoOf,
  setTraps,
  touch,
  write,
} from "./git-hostile.test-support.js";
import { providerCommands, repoFacts } from "./provider-io.io.js";

beforeEach(() => {
  cleanGitUser();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the repository facts", () => {
  it("are git's, on a repository that names programs, and run none", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    const root = plainGit(dir, "rev-parse", "--show-toplevel");
    const traps = setTraps();
    arm(dir, traps);
    touch(dir, "a.txt");
    const facts = repoFacts(dir, 10_000);
    expect([facts.branch(), facts.isDirty(), facts.root()]).toEqual([
      "main",
      false,
      root,
    ]);
    write(dir, { "new.txt": "new\n" });
    expect(facts.isDirty()).toBe(true);
    expect(traps.ran()).toEqual([]);
  });

  it("throw outside a repository: the caller holds the default", () => {
    const facts = repoFacts(makeTmpDir("none"), 10_000);
    expect(facts.branch).toThrow(/not a git repository/);
  });
});

it("an author's own command goes to the shell", () => {
  expect(providerCommands(10_000).exec("echo one && echo two")).toBe(
    "one\ntwo\n",
  );
});
