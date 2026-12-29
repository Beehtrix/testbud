/**
 * What testbud says changed inside a submodule, against what git says itself:
 * each way of ignoring one, for each kind of change. The answers must be the
 * same; only who runs `git status` in the submodule differs (#681).
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";
import { changedSince } from "./changed-files.io.js";
import {
  appendConfig,
  arm,
  cleanGitUser,
  plainGit,
  repoOf,
  setTraps,
  write,
} from "./git-hostile.test-support.js";
import { isDirty } from "./git-submodules.io.js";
import { inherited, tryGit, type GitArgs } from "./git.io.js";
import { gitChangedFiles } from "./session-changes.io.js";

let base: string;
beforeAll(() => {
  cleanGitUser();
  base = build();
});
beforeEach(() => {
  cleanGitUser();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function nest(dir: string, path: string): void {
  const sub = join(dir, path);
  mkdirSync(sub, { recursive: true });
  plainGit(sub, "init", "-q", "-b", "main", "--template=");
  write(sub, { "in.txt": "in\n" });
  plainGit(sub, "add", "-A");
  plainGit(sub, "commit", "-q", "-m", "one");
}

/** `libs/a b` is a submodule called `first`, with a submodule of its own. */
function build(): string {
  const dir = repoOf({ "a.txt": "a\n" });
  nest(dir, "libs/a b");
  nest(dir, "libs/a b/deep");
  const sub = join(dir, "libs/a b");
  plainGit(sub, "-c", "advice.addEmbeddedRepo=false", "add", "-A");
  plainGit(sub, "commit", "-q", "-m", "deep");
  write(dir, {
    ".gitmodules": '[submodule "first"]\n\tpath = libs/a b\n\turl = ./x\n',
  });
  plainGit(dir, "-c", "advice.addEmbeddedRepo=false", "add", "-A");
  plainGit(dir, "commit", "-q", "-m", "subs");
  return dir;
}

/** A copy of it, to change. */
function withSubmodules(): string {
  const dir = join(makeTmpDir("subs"), "repo");
  cpSync(base, dir, { recursive: true, preserveTimestamps: true });
  return dir;
}

const SUB = "libs/a b";

type Change = Readonly<Record<string, (dir: string) => void>>;

/** What `ignore` tells apart. */
const INSIDE: Change = {
  "a modified file": (dir) => {
    write(dir, { [`${SUB}/in.txt`]: "changed\n" });
  },
  "an untracked file": (dir) => {
    write(dir, { [`${SUB}/new.txt`]: "new\n" });
  },
  "a new commit": (dir) => {
    write(dir, { [`${SUB}/in.txt`]: "changed\n" });
    plainGit(join(dir, SUB), "commit", "-qam", "two");
  },
  // Guards: a staged commit counts even where `ignore = all` hides the rest.
  "a new commit, staged": (dir) => {
    write(dir, { [`${SUB}/in.txt`]: "changed\n" });
    plainGit(join(dir, SUB), "commit", "-qam", "two");
    plainGit(dir, "update-index", "--add", SUB);
  },
  "a new commit one level deeper, ignored there": (dir) => {
    const sub = join(dir, SUB);
    plainGit(sub, "config", "-f", ".gitmodules", "submodule.d.path", "deep");
    plainGit(sub, "config", "submodule.d.ignore", "all");
    plainGit(sub, "add", ".gitmodules");
    plainGit(sub, "commit", "-qm", "name it");
    plainGit(dir, "update-index", "--add", SUB);
    plainGit(dir, "commit", "--allow-empty", "-qm", "name it");
    write(dir, { [`${SUB}/deep/in.txt`]: "changed\n" });
    plainGit(join(sub, "deep"), "commit", "-qam", "two");
  },
  "a modified file one level deeper": (dir) => {
    write(dir, { [`${SUB}/deep/in.txt`]: "changed\n" });
  },
  "an untracked file one level deeper": (dir) => {
    write(dir, { [`${SUB}/deep/new.txt`]: "new\n" });
  },
};

const CHANGES: Change = {
  ...INSIDE,
  nothing: () => undefined,
  "no checkout": (dir) => {
    rmSync(join(dir, SUB), { recursive: true });
    mkdirSync(join(dir, SUB));
  },
  "a checkout that lost its .git": (dir) => {
    rmSync(join(dir, SUB, ".git"), { recursive: true });
  },
  "a removed folder": (dir) => {
    rmSync(join(dir, SUB), { recursive: true });
  },
};

const HOW = ["none", "untracked", "dirty", "all"];

/** Each place that says how to ignore a submodule, and the default. */
const IGNORED: Readonly<Record<string, (dir: string) => void>> = {
  "nothing said": () => undefined,
  ...Object.fromEntries(
    HOW.flatMap((how) => [
      [
        `diff.ignoreSubmodules=${how}`,
        (dir: string): void => {
          plainGit(dir, "config", "diff.ignoreSubmodules", how);
        },
      ],
      [
        `submodule.first.ignore=${how}`,
        (dir: string): void => {
          plainGit(dir, "config", "submodule.first.ignore", how);
        },
      ],
      [
        `.gitmodules ignore=${how}`,
        (dir: string): void => {
          plainGit(
            dir,
            "config",
            "-f",
            ".gitmodules",
            "submodule.first.ignore",
            how,
          );
          plainGit(dir, "commit", "-qam", "ignore");
        },
      ],
    ]),
  ),
};

const lines = (out: string): readonly string[] =>
  out.split("\n").filter((l) => l !== "");

const CASES = Object.keys(IGNORED).flatMap((ignored) =>
  Object.keys(ignored === "nothing said" ? CHANGES : INSIDE).map((change) => ({
    ignored,
    change,
  })),
);

it.each(CASES)("$change, with $ignored: listed as git lists it", (c) => {
  const dir = withSubmodules();
  IGNORED[c.ignored]?.(dir);
  CHANGES[c.change]?.(dir);
  const diff = plainGit(dir, "diff", "--name-only", "HEAD");
  expect(gitChangedFiles(dir, "HEAD")).toEqual(lines(diff));
  const status = plainGit(dir, "status", "--porcelain");
  expect(isDirty(inherited(dir))).toBe(status !== "");
  const all = ["diff", "--name-only", "--ignore-submodules=none", "HEAD"];
  expect(changedSince(dir, "HEAD")).toMatchObject({
    success: {
      changed: lines(plainGit(dir, ...all)).map((path) => ({ path })),
    },
  });
});

describe("add", () => {
  // Guards: `add` in two calls leaves the index as git's own one call does.
  it.each(Object.keys(CHANGES))("stages %s as git does", (change) => {
    const [mine, theirs] = [withSubmodules(), withSubmodules()];
    [mine, theirs].forEach((dir) => {
      CHANGES[change]?.(dir);
      write(dir, { "a.txt": "changed\n", "new.txt": "new\n" });
    });
    plainGit(theirs, "add", "-A");
    expect(tryGit(inherited(mine), ["add", "-A"]).status).toBe(0);
    const staged = (dir: string): string =>
      plainGit(dir, "ls-files", "-s").replaceAll(/^160000 \w+/gm, "160000");
    expect(staged(mine)).toBe(staged(theirs));
    const link = (dir: string): string =>
      plainGit(dir, "diff", "--cached", "--name-only", "HEAD");
    expect(link(mine)).toBe(link(theirs));
  });
});

describe("a submodule whose own config names programs", () => {
  const CALLS: readonly GitArgs[] = [
    ["status", "--porcelain"],
    ["diff", "HEAD"],
    ["diff", "--ignore-submodules=none", "--raw", "HEAD"],
    ["diff", "--submodule=diff", "HEAD"],
    ["diff-index", "HEAD"],
    ["ls-files", "-m"],
    ["add", "-A"],
    ["add", "-f", "--", SUB],
    ["archive", "--output=x.tar", "HEAD"],
    ["fetch", "origin"],
  ];

  it("no call goes into it", () => {
    const traps = setTraps();
    const dir = withSubmodules();
    const sub = join(dir, SUB);
    write(dir, { [`${SUB}/in.txt`]: "changed\n" });
    arm(sub, traps);
    appendConfig(
      join(dir, ".git"),
      `[user]\n\tname = t\n\temail = t@t\n[diff]\n\tsubmodule = diff\n[fetch]\n\trecurseSubmodules = true\n[remote "origin"]\n\turl = ${repoOf({ x: "x" })}`,
    );
    const ran = CALLS.map((args) => {
      traps.reset();
      tryGit(inherited(dir), args);
      return [args.join(" "), ...traps.ran()];
    });
    expect(ran).toEqual(CALLS.map((args) => [args.join(" ")]));
  });

  it("nor into a repository nobody added yet", () => {
    const traps = setTraps();
    const dir = repoOf({ "a.txt": "a\n" });
    nest(dir, "new one");
    write(dir, { "new one/in.txt": "changed\n" });
    arm(join(dir, "new one"), traps);
    tryGit(inherited(dir), ["status", "--porcelain"]);
    tryGit(inherited(dir), ["ls-files", "--others"]);
    expect(tryGit(inherited(dir), ["add", "-A"]).status).toBe(0);
    expect(traps.ran()).toEqual([]);
  });

  // git offers no way to keep `commit` out of a submodule; testbud commits only in copies that have none.
  it("a commit is refused rather than let in", () => {
    const dir = withSubmodules();
    const run = tryGit(inherited(dir), ["commit", "-q", "-m", "x"]);
    expect(run.status).toBe(128);
    expect(run.stderr).toContain(SUB);
  });
});
