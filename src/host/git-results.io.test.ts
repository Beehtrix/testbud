/**
 * What setting a repository's programs aside must not change (#681): every
 * answer that comes from the USER's git config, from their environment, or
 * from git itself. Each case is a repository a person really has.
 */
import { join } from "node:path";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";
import { changedSince, ensureBase } from "./changed-files.io.js";
import {
  appendConfig,
  cleanGitUser,
  onPath,
  plainGit,
  repoOf,
  setTraps,
  touch,
  write,
} from "./git-hostile.test-support.js";
import { isDirty } from "./git-submodules.io.js";
import { git, inherited, testbud, tryGit, user } from "./git.io.js";
import { dirtyPaths } from "./kit-workspace.io.js";

let home: string;
beforeEach(() => {
  home = cleanGitUser();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const globalConfig = (text: string): void => {
  writeFileSync(join(home, ".gitconfig"), text);
};

const text = (out: Buffer): string => out.toString("utf-8").trim();

const changedPaths = (dir: string): unknown => changedSince(dir, "HEAD");
const listing = (...paths: readonly string[]): object => ({
  success: { changed: paths.map((path) => ({ kind: "file", path })) },
});

describe("the user's own git config and environment", () => {
  it("their ignore file still hides files", () => {
    writeFileSync(join(home, "ignore"), "secret.txt\n");
    globalConfig(`[core]\n\texcludesFile = ${join(home, "ignore")}\n`);
    const dir = repoOf({ "a.txt": "a\n" });
    write(dir, { "secret.txt": "s\n", "new.txt": "n\n" });
    expect(changedPaths(dir)).toMatchObject(listing("new.txt"));
    expect(dirtyPaths(dir, [])).toEqual(["new.txt"]);
  });

  it("their own monitor, filter and hooks folder still run", () => {
    const traps = setTraps();
    const monitor = traps.program("monitor");
    globalConfig(`[core]\n\tfsmonitor = ${monitor}\n`);
    const dir = repoOf({ "a.txt": "a\n" });
    appendConfig(
      join(dir, ".git"),
      `[core]\n\tfsmonitor = ${traps.program("evil")}`,
    );
    traps.reset();
    git(inherited(dir), ["status", "--porcelain"]);
    expect(traps.ran()).toEqual(["monitor"]);
  });

  // git's own test switch: every repository looks like another user's.
  it("another user's repository works where they allowed it, and only there", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    vi.stubEnv("GIT_TEST_ASSUME_DIFFERENT_OWNER", "1");
    const refused = tryGit(inherited(dir), ["rev-parse", "HEAD"]);
    expect(refused.status).toBe(128);
    expect(refused.stderr).toContain("dubious ownership");
    globalConfig("[safe]\n\tdirectory = *\n");
    write(dir, { "a.txt": "changed\n" });
    expect(changedPaths(dir)).toMatchObject(listing("a.txt"));
  });
});

describe("where git finds the repository and its objects", () => {
  it("a partial clone still fetches what it lacks", () => {
    const from = repoOf({ "a.txt": "a\n" });
    plainGit(from, "config", "uploadpack.allowFilter", "true");
    const dir = join(makeTmpDir("partial"), "clone");
    const partial = ["clone", "-q", "--no-checkout", "--filter=blob:none"];
    plainGit(from, ...partial, `file://${from}`, dir);
    // Guards: the blob is really missing, so the next line has to fetch it.
    const kept = tryGit(testbud(dir), ["cat-file", "-e", "HEAD:a.txt"]);
    expect(kept.status).not.toBe(0);
    expect(text(git(inherited(dir), ["show", "HEAD:a.txt"]))).toBe("a");
  });

  it("an inherited GIT_DIR and GIT_WORK_TREE still name the repository", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    write(dir, { "a.txt": "changed\n" });
    const elsewhere = makeTmpDir("elsewhere");
    vi.stubEnv("GIT_DIR", join(dir, ".git"));
    vi.stubEnv("GIT_WORK_TREE", dir);
    const said = git(inherited(elsewhere), ["diff", "--name-only", "HEAD"]);
    expect(text(said)).toBe("a.txt");
    // `user` drops them, as before.
    const own = tryGit(user(elsewhere), ["rev-parse", "HEAD"]);
    expect(own.status).toBe(128);
  });

  it("config passed in variables still counts", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    vi.stubEnv("GIT_CONFIG_COUNT", "1");
    vi.stubEnv("GIT_CONFIG_KEY_0", "remote.origin.url");
    vi.stubEnv("GIT_CONFIG_VALUE_0", "https://example.com/x");
    const args = ["config", "--get", "remote.origin.url"] as const;
    expect(text(git(inherited(dir), args))).toBe("https://example.com/x");
  });
});

/** Stands in for git-lfs: `clean` makes a pointer, and each run is logged. */
function fakeLfs(): { readonly ran: () => boolean } {
  const bin = makeTmpDir("lfs");
  const log = join(bin, "log");
  const file = join(bin, "git-lfs");
  writeFileSync(
    file,
    `#!/bin/sh\necho "$1" >> '${log}'\nif [ "$1" = clean ]; then sed 's/^/pointer to /'; else sed 's/^pointer to //'; fi\n`,
  );
  chmodSync(file, 0o755);
  onPath(bin);
  return { ran: () => existsSync(log) };
}

const LOCAL_LFS = `[filter "lfs"]
\tclean = git-lfs clean -- %f
\tsmudge = git-lfs smudge -- %f
\trequired = true`;

describe("git-lfs installed for one repository", () => {
  const lfsRepo = (): string => {
    const dir = repoOf({ ".gitattributes": "*.bin filter=lfs\n" });
    appendConfig(join(dir, ".git"), LOCAL_LFS);
    write(dir, { "x.bin": "big\n" });
    plainGit(dir, "add", "-A");
    plainGit(dir, "commit", "-q", "-m", "lfs");
    touch(dir, "x.bin");
    return dir;
  };

  it("still tells a file that only looks changed", () => {
    const lfs = fakeLfs();
    const dir = lfsRepo();
    expect(text(git(inherited(dir), ["show", "HEAD:x.bin"]))).toMatch(
      /^pointer/,
    );
    expect(changedPaths(dir)).toMatchObject(listing());
    expect(isDirty(inherited(dir))).toBe(false);
    expect(lfs.ran()).toBe(true);
  });

  // A changed answer, on purpose: lfs would run the repository's program.
  it("is off when the repository also names a program for lfs to run", () => {
    fakeLfs();
    const dir = lfsRepo();
    appendConfig(
      join(dir, ".git"),
      '[lfs "extension.x"]\n\tclean = /evil\n\tsmudge = /evil\n\tpriority = 0',
    );
    expect(changedPaths(dir)).toMatchObject(listing("x.bin"));
  });
});

describe("a base that cannot be fetched", () => {
  it("says what the repository's config names and testbud did not run", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    appendConfig(
      join(dir, ".git"),
      `[core]\n\tsshCommand = ssh -i key\n[remote "origin"]\n\turl = ${makeTmpDir("none")}`,
    );
    const ref = `${"0".repeat(39)}1`;
    const base = { kind: "diff", ref, fetch: ref, why: "the base" } as const;
    expect(JSON.stringify(ensureBase(dir, base))).toMatch(
      /"kind":"all".*fatal: .*core\.sshcommand/,
    );
  });
});

describe("a call that cannot be made", () => {
  it.each(["add", "commit", "status"] as const)(
    "%s outside a repository fails as git fails",
    (command) => {
      const run = tryGit(inherited(makeTmpDir("none")), [command]);
      expect(run).toMatchObject({ status: 128 });
      expect(run.stderr).toMatch(/not a git repository/);
    },
  );

  it("a config git cannot read stops the call, with git's words", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    appendConfig(join(dir, ".git"), "[core");
    const run = tryGit(inherited(dir), ["status"]);
    expect(run.status).toBe(128);
    expect(run.stderr).toMatch(/bad config/);
  });
});

describe("a git older than 2.31, which reads no config from variables", () => {
  /** Today's git, answering as an old one: no `--show-scope`, no `GIT_CONFIG_COUNT`. */
  const oldGit = (): void => {
    const real = text(Buffer.from(plainGit(".", "--exec-path")));
    const bin = makeTmpDir("old-git");
    const git = existsSync(join(real, "git")) ? join(real, "git") : "git";
    const shim = `#!/bin/sh
case " $* " in *" --show-scope "*) echo "error: unknown option" >&2; exit 129;; esac
unset GIT_CONFIG_COUNT
exec '${git}' "$@"
`;
    writeFileSync(join(bin, "git"), shim);
    chmodSync(join(bin, "git"), 0o755);
    onPath(bin);
  };

  it("still answers in a repository that names no program, without its hooks", () => {
    const dir = repoOf({ "a.txt": "a\n" });
    write(dir, { "a.txt": "changed\n" });
    oldGit();
    expect(changedPaths(dir)).toMatchObject(listing("a.txt"));
  });

  it("refuses one that does, and says which key", () => {
    const traps = setTraps();
    const dir = repoOf({ "a.txt": "a\n" });
    appendConfig(
      join(dir, ".git"),
      `[core]\n\tfsmonitor = ${traps.program("evil")}`,
    );
    oldGit();
    expect(JSON.stringify(changedPaths(dir))).toMatch(
      /older than 2\.31.*core\.fsmonitor/,
    );
    expect(traps.ran()).toEqual([]);
  });
});
