/**
 * What a git call is and how it ended, for `./git.io.ts`, the one place that
 * makes one: the environments a caller picks from, the subcommands testbud
 * uses, and the error of a call that failed.
 */
import { gitEnv } from "./git-env.io.js";

/**
 * Every subcommand testbud uses. A new one is a decision: which config keys it
 * reads that name a program, and whether it goes into a submodule. The tests
 * run each with every such key (`./git.io.test.ts`).
 */
export type GitSubcommand =
  | "add"
  | "apply"
  | "archive"
  | "branch"
  | "cat-file"
  | "check-attr"
  | "check-ignore"
  | "clone"
  | "commit"
  | "commit-tree"
  | "config"
  | "diff"
  | "diff-index"
  | "fetch"
  | "hash-object"
  | "init"
  | "ls-files"
  | "ls-tree"
  | "merge-base"
  | "read-tree"
  | "remote"
  | "rev-parse"
  | "show"
  | "status"
  | "update-index"
  | "update-ref"
  | "write-tree";

export type GitArgs = readonly [GitSubcommand, ...string[]];

/** Where a git process runs, with which environment and stdin. */
export interface GitCall {
  readonly cwd: string;
  readonly env: Readonly<NodeJS.ProcessEnv>;
  readonly input?: string | Buffer;
  /** A git dir kept apart from the work tree it records (`--git-dir`, `--work-tree`). */
  readonly apart?: { readonly gitDir: string; readonly workTree?: string };
  /** Milliseconds before the process is killed. */
  readonly timeout?: number;
}

/** How a call ended. `error` is set when git could not start or was stopped. */
export interface GitRun {
  readonly status: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: Buffer;
  readonly stderr: string;
  readonly error?: Error;
}

/** This process's git, its environment untouched. */
export const inherited = (cwd: string): GitCall => ({ cwd, env: process.env });

/** The user's git: their config on, every inherited `GIT_*` dropped. */
export const user = (cwd: string, input?: string): GitCall => ({
  cwd,
  env: Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
  ),
  ...(input === undefined ? {} : { input }),
});

/** testbud's git: the user's global and system config off. */
export const testbud = (cwd: string, input?: string | Buffer): GitCall => ({
  cwd,
  env: gitEnv(),
  ...(input === undefined ? {} : { input }),
});

/** A git call that failed, with the fields `execFileSync` puts on its error. */
export class GitError extends Error {
  readonly status: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;
  constructor(args: readonly string[], run: GitRun) {
    super(`Command failed: git ${args.join(" ")}\n${run.stderr}`);
    this.status = run.status;
    this.signal = run.signal;
    this.stderr = run.stderr;
  }
}

/** The options that name an `apart` repository. */
export const apartOptions = ({ apart }: GitCall): readonly string[] =>
  apart === undefined
    ? []
    : [
        `--git-dir=${apart.gitDir}`,
        ...(apart.workTree === undefined
          ? []
          : [`--work-tree=${apart.workTree}`]),
      ];
