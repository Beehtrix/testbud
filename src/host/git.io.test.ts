/**
 * The git door: every subcommand testbud uses, on repositories whose own
 * config names a program under every key git runs one from (#681).
 *
 * Each program logs its name. The control runs plain git on the same
 * repository and sees each one run, so an empty log for testbud's call means
 * the call was safe, not that the trap was broken.
 */
import { chmodSync, cpSync } from "node:fs";
import { join } from "node:path";
import { keys } from "remeda";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";
import {
  appendConfig,
  cleanGitUser,
  gitIsAtLeast,
  plainGit,
  plainGitAnyway,
  repoOf,
  setTraps,
  touch,
  write,
  type Traps,
} from "./git-hostile.test-support.js";
import {
  inherited,
  testbud,
  tryGit,
  user,
  type GitArgs,
  type GitCall,
  type GitSubcommand,
} from "./git.io.js";

let traps: Traps;
beforeEach(() => {
  cleanGitUser();
  traps = setTraps();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Each subcommand (the type wants them all), reading ones first, as testbud calls it, on the fixture. `in` is its stdin. */
const CALLS: Readonly<
  Record<
    GitSubcommand,
    readonly { readonly args: readonly string[]; readonly in?: string }[]
  >
> = {
  "rev-parse": [{ args: ["--show-toplevel"] }, { args: ["--verify", "HEAD"] }],
  "merge-base": [{ args: ["other", "HEAD"] }],
  diff: [
    { args: ["--raw", "--no-renames", "-z", "HEAD"] },
    { args: ["HEAD", "--name-only", "-z", "--no-renames", "--", "."] },
    { args: ["HEAD"] },
  ],
  "diff-index": [
    { args: ["--cached", "--raw", "-z", "HEAD"] },
    { args: ["--raw", "-z", "HEAD"] },
  ],
  status: [{ args: ["--porcelain"] }],
  "ls-files": [
    { args: ["-s", "-z"] },
    { args: ["-d", "-m", "-z"] },
    { args: ["--others", "--exclude-standard", "-z"] },
  ],
  "ls-tree": [{ args: ["-r", "-z", "HEAD"] }],
  "check-attr": [{ args: ["-z", "--stdin", "filter"], in: "a.txt" }],
  "check-ignore": [{ args: ["--stdin", "-z"], in: "a.txt" }],
  "cat-file": [
    { args: ["--batch"], in: "HEAD:a.txt\n" },
    { args: ["-e", "HEAD:a.txt"] },
  ],
  show: [{ args: ["HEAD:a.txt"] }, { args: ["HEAD"] }],
  archive: [{ args: ["--format=tar", "HEAD"] }],
  branch: [{ args: ["--show-current"] }],
  config: [{ args: ["--get", "remote.origin.url"] }],
  remote: [{ args: ["-v"] }],
  "hash-object": [{ args: ["-w", "--stdin"], in: "x" }, { args: ["a.txt"] }],
  fetch: [{ args: ["--no-tags", "--depth=1", "origin", "main"] }],
  clone: [{ args: ["-q", "--no-hardlinks", ".", "copy"] }],
  init: [{ args: ["-q"] }],
  apply: [
    {
      args: ["--binary", "-"],
      in: "--- /dev/null\n+++ b/patched.txt\n@@ -0,0 +1 @@\n+x\n",
    },
  ],
  "update-index": [
    { args: ["--add", "--remove", "-z", "--stdin"], in: "a.txt\0x.bin" },
  ],
  add: [{ args: ["-A", "-f"] }, { args: ["-A", "--ignore-errors"] }],
  "write-tree": [{ args: [] }],
  commit: [{ args: ["-q", "-m", "two"] }],
  "commit-tree": [{ args: ["HEAD^{tree}", "-m", "x"] }],
  "update-ref": [{ args: ["refs/heads/moved", "HEAD"] }],
  "read-tree": [{ args: ["HEAD"] }],
};

interface Trap {
  /** The trap's name, as it logs itself. */
  readonly name: string;
  /** Plain git that runs it on this fixture. */
  readonly control: readonly string[];
  /** Plain git to run first. */
  readonly before?: readonly string[];
  readonly input?: string;
  /** The first git that has the key. */
  readonly since?: readonly [number, number];
}

/** Repositories: the traps of one do not get in each other's way. */
interface Fixture {
  readonly title: string;
  readonly traps: readonly Trap[];
  /** The repository's config; `p(name, then)` is the trap `name`. */
  readonly config: (p: Traps["program"]) => string;
  /** Programs in its work tree, by path. */
  readonly files?: Readonly<Record<string, string>>;
}

const LOGIN = "protocol=https\nhost=example.invalid\n\n";
const SSH_SIGN = ["-c", "gpg.format=ssh"];
const HOOKS = ["pre-commit", "post-index-change", "reference-transaction"];

const FIXTURES: readonly Fixture[] = [
  {
    title: "the work tree, signing, prompts and output",
    traps: [
      { name: "fsmonitor", control: ["status"] },
      { name: "clean", control: ["add", "a.txt", "same.txt"] },
      { name: "smudge", control: ["checkout", "other", "--", "a.txt"] },
      { name: "textconv", control: ["log", "-p"] },
      { name: "diff-external", control: ["diff", "HEAD", "--", "plain"] },
      { name: "diff-command", control: ["diff", "HEAD", "--", "x.cmd"] },
      {
        name: "merge-driver",
        before: ["stash"],
        control: ["merge", "other"],
      },
      { name: "pager", control: ["grep", "-O", "a"] },
      { name: "editor", control: ["commit", "--amend"] },
      {
        name: "sequence-editor",
        control: ["rebase", "-i", "--autostash", "--root"],
      },
      { name: "gpg", control: ["commit", "-S", "--allow-empty", "-m", "s"] },
      {
        name: "ssh-keygen",
        control: [
          ...[...SSH_SIGN, "-c", "user.signingkey=key::ssh-rsa AAAA"],
          ...["commit", "-S", "--allow-empty", "-m", "s"],
        ],
      },
      {
        name: "ssh-default-key",
        control: [...SSH_SIGN, "commit", "-S", "--allow-empty", "-m", "s"],
      },
      {
        name: "gpgsm",
        control: [
          ...["-c", "gpg.format=x509"],
          ...["commit", "-S", "--allow-empty", "-m", "s"],
        ],
      },
      { name: "tar", control: ["archive", "--format=trap", "HEAD"] },
      { name: "alias", control: ["trapped"] },
      { name: "credential", control: ["credential", "fill"], input: LOGIN },
      { name: "askpass", control: ["credential", "fill"], input: LOGIN },
      { name: "ssh", control: ["fetch", "origin"] },
      {
        name: "diff-filter",
        control: ["-c", "color.ui=always", "add", "-p"],
        input: "q\n",
      },
      {
        name: "trailer",
        control: ["interpret-trailers", "--trailer", "trap: x"],
      },
      {
        name: "config-hook",
        control: ["commit", "--allow-empty", "-m", "h"],
        since: [2, 54],
      },
      ...HOOKS.map((name) => ({
        name,
        control: ["commit", "--allow-empty", "-m", "h"],
      })),
    ],
    config: (p) => `
[core]
\tfsmonitor = ${p("fsmonitor")}
\tpager = ${p("pager")}
\teditor = ${p("editor")}
\taskPass = ${p("askpass")}
\tsshCommand = ${p("ssh")}
[sequence]
\teditor = ${p("sequence-editor")}
[filter "trap"]
\tclean = ${p("clean", "cat")}
\tsmudge = ${p("smudge", "cat")}
\trequired = true
[diff]
\texternal = ${p("diff-external")}
[diff "text"]
\ttextconv = ${p("textconv", 'cat "$1"')}
[diff "command"]
\tcommand = ${p("diff-command")}
[merge "trap"]
\tdriver = ${p("merge-driver")} %A
[gpg]
\tprogram = ${p("gpg")}
[gpg "ssh"]
\tprogram = ${p("ssh-keygen")}
\tdefaultKeyCommand = ${p("ssh-default-key")}
[gpg "x509"]
\tprogram = ${p("gpgsm")}
[tar "trap"]
\tcommand = ${p("tar")}
[pager]
\tdiff = ${p("pager-diff")}
[alias]
\ttrapped = !${p("alias")}
[credential]
\thelper = ${p("credential")}
[interactive]
\tdiffFilter = ${p("diff-filter", "cat")}
[trailer "trap"]
\tcommand = ${p("trailer")}
[hook "trap"]
\tcommand = ${p("config-hook")}
\tevent = pre-commit
\tevent = post-index-change
\tevent = reference-transaction
[remote "origin"]
\turl = ssh://127.0.0.1/x.git
\tfetch = +refs/heads/*:refs/remotes/origin/*`,
  },
  {
    title: "a long-running filter",
    traps: [{ name: "process", control: ["add", "x.bin"] }],
    config: (p) => `
[filter "trapped"]
\tprocess = ${p("process")}
\trequired = true`,
  },
  {
    title: "a hooks folder of its own",
    traps: HOOKS.map((name) => ({
      name,
      control: ["commit", "--allow-empty", "-m", "h"],
    })),
    config: (p) => {
      HOOKS.forEach((h) => p(h));
      return `[core]\n\thooksPath = ${traps.dir}`;
    },
  },
  {
    title: "a git:// proxy",
    traps: [{ name: "git-proxy", control: ["fetch", "origin"] }],
    config: (p) => `
[core]
\tgitProxy = ${p("git-proxy")}
[remote "origin"]
\turl = git://127.0.0.1/x.git`,
  },
  {
    title: "an ext:: address",
    traps: [{ name: "ext", control: ["fetch", "origin"] }],
    config: (p) => `
[protocol]
\tallow = always
[protocol "ext"]
\tallow = always
[remote "origin"]
\turl = ext::${p("ext")}`,
  },
  {
    title: "a remote helper picked by path",
    traps: [{ name: "vcs", control: ["fetch", "origin"] }],
    config: () => `
[remote "origin"]
\turl = x
\tvcs = trap/vcs`,
    files: { "git-remote-trap/vcs": "vcs" },
  },
  {
    title: "a remote helper that is an alias",
    traps: [{ name: "helper", control: ["fetch", "origin"] }],
    config: (p) => `
[alias]
\tremote-trap = !${p("helper")}
[remote "origin"]
\turl = trap::x`,
  },
  {
    title: "a remote on this machine",
    traps: [
      { name: "upload-pack", control: ["fetch", "origin"] },
      { name: "alternate-refs", control: ["fetch", "good"] },
      {
        name: "recent-objects",
        before: ["hash-object", "-w", "plain"],
        control: ["gc", "--prune=now"],
      },
    ],
    config: (p) => `
[core]
\talternateRefsCommand = ${p("alternate-refs")}
[gc]
\trecentObjectsHook = ${p("recent-objects")}
\tauto = 1
\tautoDetach = false
[remote "origin"]
\turl = ${makeTmpDir("none")}
\tuploadpack = ${p("upload-pack")}
\treceivepack = ${p("receive-pack")}
[remote "good"]
\turl = ${repoOf({ "other.txt": "o\n" })}
\tfetch = +refs/heads/*:refs/remotes/good/*`,
  },
];

const ATTRIBUTES = `*.txt filter=trap diff=text merge=trap
*.bin filter=trapped
*.cmd diff=command
`;

/** The repository every fixture starts from: two branches, a change of each kind, borrowed objects. */
function baseRepo(): string {
  const dir = repoOf({
    "a.txt": "a\n",
    "same.txt": "same\n",
    "x.bin": "bin\n",
    "x.cmd": "cmd\n",
    plain: "plain\n",
    ".gitattributes": ATTRIBUTES,
  });
  plainGit(dir, "checkout", "-q", "-b", "other");
  write(dir, { "a.txt": "other\n" });
  plainGit(dir, "commit", "-q", "-am", "other");
  plainGit(dir, "checkout", "-q", "main");
  write(dir, { "a.txt": "main\n" });
  plainGit(dir, "commit", "-q", "-am", "main");
  const lender = repoOf({ lent: "lent\n" });
  write(dir, {
    ".git/objects/info/alternates": `${join(lender, ".git", "objects")}\n`,
    "a.txt": "changed\n",
    "x.cmd": "changed\n",
    plain: "changed\n",
    "new.txt": "new\n",
  });
  touch(dir, "same.txt");
  touch(dir, "x.bin");
  return dir;
}

/** A repository with the fixture's config, and its hooks where git looks by default. */
function armed(base: string, fixture: Fixture): string {
  const dir = join(makeTmpDir("armed"), "repo");
  cpSync(base, dir, { recursive: true, preserveTimestamps: true });
  const hooks = fixture.traps.filter((t) => HOOKS.includes(t.name));
  const programs = [
    ...hooks.map(({ name }) => [`.git/hooks/${name}`, name] as const),
    ...Object.entries(fixture.files ?? {}),
  ];
  programs.forEach(([path, name]) => {
    write(dir, { [path]: `#!/bin/sh\nexec '${traps.program(name)}'\n` });
    chmodSync(join(dir, path), 0o755);
  });
  appendConfig(join(dir, ".git"), fixture.config(traps.program));
  return dir;
}

const MODES: Readonly<Record<string, (cwd: string) => GitCall>> = {
  inherited,
  user,
  testbud,
};

/** The subcommands that ran a program, with its name. */
function ranUnder(
  dir: string,
  mode: (cwd: string) => GitCall,
): readonly string[] {
  return keys(CALLS).flatMap((sub) =>
    CALLS[sub].flatMap(({ args, in: input }) => {
      traps.reset();
      const call: GitCall = { ...mode(dir), ...(input ? { input } : {}) };
      const full: GitArgs = [sub, ...args];
      tryGit(call, full);
      return traps.ran().map((name) => `git ${full.join(" ")}: ${name}`);
    }),
  );
}

describe.each(FIXTURES)("a repository that names $title", (fixture) => {
  // Guards: a trap that no git ever runs would make the next test pass for nothing.
  it("has plain git run every program", () => {
    const base = baseRepo();
    const due = fixture.traps.filter(
      ({ since }) => since === undefined || gitIsAtLeast(since),
    );
    const silent = due.filter(({ name, before, control, input }) => {
      const dir = armed(base, fixture);
      if (before !== undefined) plainGitAnyway(dir, before);
      traps.reset();
      plainGitAnyway(dir, control, input);
      return !traps.ran().includes(name);
    });
    expect(silent.map((t) => t.name)).toEqual([]);
  });

  it.each(Object.keys(MODES))("no call runs one (%s)", (mode) => {
    const dir = armed(baseRepo(), fixture);
    expect(ranUnder(dir, MODES[mode] ?? inherited)).toEqual([]);
  });
});

// Git reads no `protocol.*` setting when this variable is there.
it("an ext:: address is refused under an inherited GIT_ALLOW_PROTOCOL too", () => {
  const ext = FIXTURES.find((f) => f.title === "an ext:: address");
  if (ext === undefined) throw new Error("the ext:: fixture is gone");
  const dir = armed(baseRepo(), ext);
  vi.stubEnv("GIT_ALLOW_PROTOCOL", "file:ext");
  traps.reset();
  plainGitAnyway(dir, ["fetch", "origin"]);
  // Guards: the variable does let plain git run the program.
  expect(traps.ran()).toContain("ext");
  expect(ranUnder(dir, inherited)).toEqual([]);
});
