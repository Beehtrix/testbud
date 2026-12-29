/**
 * Repositories whose own git config names programs, for the tests that no git
 * testbud starts runs one (`./git.io.test.ts`, `./git-callers.io.test.ts`).
 * Each program only appends its name to a log, so a test reads what ran.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import { vi } from "vitest";

import { makeTmpDir } from "../core/tmp-root.js";

/** Programs that log their name, and the names that ran. */
export interface Traps {
  readonly dir: string;
  /** A program called `name` that logs itself, then runs `then` (`cat` for a filter). */
  readonly program: (name: string, then?: string) => string;
  readonly ran: () => readonly string[];
  readonly reset: () => void;
}

export function setTraps(): Traps {
  const dir = makeTmpDir("traps");
  const log = join(dir, "ran.log");
  const program = (name: string, then = ""): string => {
    const file = join(dir, name);
    writeFileSync(file, `#!/bin/sh\necho '${name}' >> '${log}'\n${then}\n`);
    chmodSync(file, 0o755);
    return file;
  };
  return {
    dir,
    program,
    ran: () =>
      existsSync(log)
        ? [...new Set(readFileSync(log, "utf-8").trim().split("\n"))]
        : [],
    reset: () => {
      rmSync(log, { force: true });
    },
  };
}

/** A machine with no git config of its own: no inherited `GIT_*`, an empty HOME. Returns HOME. */
export function cleanGitUser(): string {
  const home = makeTmpDir("git-home");
  Object.keys(process.env)
    .filter((k) => k.startsWith("GIT_"))
    .forEach((k) => vi.stubEnv(k, undefined));
  vi.stubEnv("HOME", home);
  vi.stubEnv("XDG_CONFIG_HOME", undefined);
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  return home;
}

const AS = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};

/** Plain git, as a person runs it; throws when it fails. */
export function plainGit(cwd: string, ...args: readonly string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf-8",
    env: { ...process.env, ...AS },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Plain git whose failure is expected: a trap in its way is no help to it. */
export function plainGitAnyway(
  cwd: string,
  args: readonly string[],
  input = "",
): void {
  spawnSync("git", args, { cwd, env: { ...process.env, ...AS }, input });
}

/** Write `files` under `dir`, folders made. */
export function write(
  dir: string,
  files: Readonly<Record<string, string>>,
): void {
  Object.entries(files).forEach(([path, text]) => {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  });
}

/** A repository with one commit of `files`. */
export function repoOf(files: Readonly<Record<string, string>>): string {
  const dir = makeTmpDir("repo");
  plainGit(dir, "init", "-q", "-b", "main", "--template=");
  write(dir, files);
  plainGit(dir, "add", "-A");
  plainGit(dir, "commit", "-q", "-m", "one");
  return dir;
}

const ago = (days: number): Date => new Date(Date.now() - days * 86_400_000);

/** Same bytes, another time: git must read the file again, through its clean filter. */
export function touch(...path: readonly string[]): void {
  utimesSync(join(...path), ago(2), ago(2));
}

/** The git dir's config, by hand: git itself refuses to write some of these. */
export function appendConfig(gitDir: string, text: string): void {
  const file = join(gitDir, "config");
  writeFileSync(file, `${readFileSync(file, "utf-8")}\n${text}\n`);
}

/**
 * Give the repository at `dir` a config that names a trap everywhere git
 * reads one while it compares, lists or stages: the monitor, the filters of
 * every file, the diff drivers, and every hook.
 */
export function arm(dir: string, traps: Traps, prefix = ""): void {
  const p = (name: string, then?: string): string =>
    traps.program(`${prefix}${name}`, then);
  const git = join(dir, ".git");
  appendConfig(
    git,
    `[core]
\tfsmonitor = ${p("fsmonitor")}
\tsshCommand = ${p("ssh")}
\taskPass = ${p("askpass")}
\tpager = ${p("pager")}
[filter "trap"]
\tclean = ${p("clean", "cat")}
\tsmudge = ${p("smudge", "cat")}
\trequired = true
[diff]
\texternal = ${p("diff-external")}
[diff "trap"]
\ttextconv = ${p("textconv", "cat")}`,
  );
  mkdirSync(join(git, "info"), { recursive: true });
  writeFileSync(join(git, "info", "attributes"), "* filter=trap diff=trap\n");
  [
    "post-index-change",
    "pre-commit",
    "post-checkout",
    "reference-transaction",
  ].forEach((hook) => {
    mkdirSync(join(git, "hooks"), { recursive: true });
    const at = join(git, "hooks", hook);
    writeFileSync(at, readFileSync(p(hook), "utf-8"));
    chmodSync(at, 0o755);
  });
}

/** `dir` first on PATH, for the test. */
export function onPath(dir: string): void {
  vi.stubEnv("PATH", `${dir}${delimiter}${process.env["PATH"] ?? ""}`);
}

/** Whether the git on PATH is `major.minor` or newer. */
export function gitIsAtLeast([major, minor]: readonly [
  number,
  number,
]): boolean {
  const said = plainGit(".", "--version");
  const [, a = "0", b = "0"] = /^git version (\d+)\.(\d+)/.exec(said) ?? [];
  return Number(a) > major || (Number(a) === major && Number(b) >= minor);
}
