/**
 * Every function that asks git about a repository, run on one whose own config
 * names a program for each thing git can start while it lists, compares or
 * stages (#681). Whatever module holds the call, no program may run, and the
 * answer is the one git gives without them.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";
import {
  committedIgnoreFileLacksEntries,
  trackedLocalFiles,
} from "../local-files-tracked.js";
import { copyBaseTree, placeInRepo } from "./base-tree.io.js";
import { changedSince, ensureBase, readBaseFacts } from "./changed-files.io.js";
import { projectRoot } from "./eval-code-files.io.js";
import {
  arm,
  cleanGitUser,
  plainGit,
  plainGitAnyway,
  repoOf,
  setTraps,
  touch,
  write,
  type Traps,
} from "./git-hostile.test-support.js";
import { findInstalls } from "./installs.io.js";
import { commitTree, dirtyPaths, isShallow } from "./kit-workspace.io.js";
import { detectManager, hasCommittableLockfile } from "./package-manager.io.js";
import {
  buildTemplate,
  cloneTemplate,
  recordTrialBase,
  touchedPaths,
} from "./repo-copy.io.js";
import { repoFacts } from "./provider-io.io.js";
import { gitChangedFiles, gitHead } from "./session-changes.io.js";
import { snapshotProject } from "./snapshot.io.js";

let traps: Traps;
beforeEach(() => {
  cleanGitUser();
  traps = setTraps();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const ZERO = "0".repeat(39);

/** One commit, then a changed file, a touched one, a new one, and the traps. */
function hostileRepo(): string {
  const dir = repoOf({
    "a.txt": "a\n",
    "b.txt": "b\n",
    "same.txt": "same\n",
    ".gitignore": "out/\n",
  });
  arm(dir, traps);
  write(dir, { "b.txt": "changed\n", "new.txt": "new\n", "out/x": "x\n" });
  touch(dir, "same.txt");
  return dir;
}

/** A repository inside `dir`, committed as a submodule, armed, with a change in it. */
function hostileSubmodule(dir: string): void {
  const sub = join(dir, "sub");
  mkdirSync(sub);
  plainGit(sub, "init", "-q", "--template=");
  write(sub, { "in.txt": "in\n" });
  plainGit(sub, "add", "-A");
  plainGit(sub, "commit", "-q", "-m", "sub");
  plainGit(dir, "add", "sub");
  plainGit(dir, "commit", "-q", "-m", "with sub");
  arm(sub, traps, "sub-");
  write(sub, { "in.txt": "changed\n" });
}

describe("a repository whose own config names programs", () => {
  // Guards: the traps are live, so an empty log below means something.
  it("has plain git run them", () => {
    const dir = hostileRepo();
    plainGitAnyway(dir, ["status"]);
    expect(traps.ran()).toContain("fsmonitor");
    plainGitAnyway(dir, ["add", "-A"]);
    expect(traps.ran()).toContain("clean");
    expect(traps.ran()).toContain("post-index-change");
  });

  it("test --changed: lists the changes and runs none", () => {
    const dir = hostileRepo();
    const found = changedSince(dir, "HEAD");
    expect(traps.ran()).toEqual([]);
    expect(found).toMatchObject({
      success: {
        changed: [
          { kind: "file", path: "b.txt" },
          { kind: "file", path: "new.txt" },
        ],
      },
    });
  });

  it("test --changed: fetches no base through the repository's own ssh command", () => {
    const dir = hostileRepo();
    plainGit(dir, "remote", "add", "origin", "ssh://127.0.0.1:1/x.git");
    const ref = `${ZERO}1`;
    ensureBase(dir, { kind: "diff", ref, fetch: ref, why: "the base" });
    readBaseFacts(dir, {});
    expect(traps.ran()).toEqual([]);
  });

  it("audit --compare: copies the base and runs none", () => {
    const dir = hostileRepo();
    expect(copyBaseTree(dir, "HEAD").kind).toBe("copied");
    placeInRepo(dir);
    expect(traps.ran()).toEqual([]);
  });

  it("the local-files warning, session changes and the project root run none", () => {
    const dir = hostileRepo();
    trackedLocalFiles(dir);
    committedIgnoreFileLacksEntries(dir);
    projectRoot(dir);
    expect(gitHead(dir)).toMatch(/^[0-9a-f]{40}$/);
    expect(gitChangedFiles(dir, "HEAD")).toEqual(["b.txt", "new.txt"]);
    expect(traps.ran()).toEqual([]);
  });
});

describe("a repository whose own config names programs, copied or set up", () => {
  it("init: asks whether the lockfile is ignored and runs none", async () => {
    const dir = hostileRepo();
    writeFileSync(join(dir, "package-lock.json"), "{}");
    const npm = await detectManager(dir);
    expect(await hasCommittableLockfile(npm, dir)).toBe(true);
    expect(traps.ran()).toEqual([]);
  });

  it("a run request's workspace: reads the repository and runs none", () => {
    const dir = hostileRepo();
    const sha = plainGit(dir, "rev-parse", "HEAD");
    traps.reset();
    expect(dirtyPaths(dir, [])).toEqual(["b.txt", "new.txt"]);
    isShallow(dir);
    commitTree(dir, sha, []);
    findInstalls(dir, sha);
    expect(traps.ran()).toEqual([]);
  });

  it("a hook's git facts: read the repository and run none", () => {
    const facts = repoFacts(hostileRepo(), 10_000);
    expect(facts.isDirty()).toBe(true);
    expect(facts.branch()).toBe("main");
    facts.root();
    expect(traps.ran()).toEqual([]);
  });

  it("a harness test's snapshot: copies the project and runs none", () => {
    const dir = hostileRepo();
    const project = {
      kind: "repo",
      dir,
      includeIgnored: [],
      overlay: [],
    } as const;
    snapshotProject(project, makeTmpDir("copy"));
    expect(traps.ran()).toEqual([]);
  });
});

describe("a submodule whose own config names programs", () => {
  // Guards: git goes into a submodule with that submodule's config.
  it("has plain git run them", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    hostileSubmodule(dir);
    plainGitAnyway(dir, ["status"]);
    expect(traps.ran()).toContain("sub-fsmonitor");
  });

  it("test --changed: lists the changed submodule and runs none", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    hostileSubmodule(dir);
    expect(changedSince(dir, "HEAD")).toMatchObject({
      success: { changed: [{ kind: "tree", path: "sub" }] },
    });
    expect(gitChangedFiles(dir, "HEAD")).toEqual(["sub"]);
    expect(dirtyPaths(dir, [])).toEqual(["sub"]);
    expect(repoFacts(dir, 10_000).isDirty()).toBe(true);
    expect(traps.ran()).toEqual([]);
  });

  // The agent of a trial writes this repository, so its config is a way out of the trial's sandbox.
  it("scoring a trial: records the agent's nested repository and runs none", () => {
    const template = buildTemplate({
      dir: repoOf({ "a.txt": "a\n" }),
      ref: "HEAD",
    });
    const cwd = makeTmpDir("trial");
    cloneTemplate(template, cwd);
    hostileSubmodule(cwd);
    const gitDir = makeTmpDir("base");
    const { baseTree } = recordTrialBase(template, {
      gitDir,
      cwd,
      armPaths: [],
    });
    const base = { gitDir, baseTree };
    write(join(cwd, "sub"), { "in.txt": "again\n" });
    traps.reset();
    expect(touchedPaths(base, cwd).rows).toEqual([]);
    expect(traps.ran()).toEqual([]);
    plainGitAnyway(join(cwd, "sub"), ["commit", "-qam", "agent"]);
    traps.reset();
    const rows = touchedPaths(base, cwd).rows.map((r) => r.path);
    expect(rows).toEqual(["sub"]);
    expect(traps.ran()).toEqual([]);
  });
});
