/**
 * The machine side of a repo workspace (testbud#416): the sealed template a
 * workspace eval clones per trial, and the per-trial base record its scoring
 * diffs against. Part of the host adapter of core's `WorkspaceHost` port,
 * which `./workspace-host.io.ts` assembles. The pure half is
 * `src/core/workspace.ts`.
 *
 * Facts this file is built on, each measured (design v7.1 and its reviews):
 *
 * - The template is the commit's STORED bytes, written by the snapshot's
 *   commit mode (`./snapshot-git.io.ts` `copyCommit`), never a worktree and
 *   never `git archive`: no untracked or ignored file of the checkout (a
 *   `.env`) reaches the copy, and no attribute runs, so an `export-ignore`
 *   path (a `.claude/`) stays and `export-subst` rewrites nothing. A path a
 *   filter (LFS) owns stores a pointer, so it is refused, not copied.
 * - The base of a trial lives in a git dir the PARENT owns, beside the trial
 *   and never in it. The agent's `commit --amend`, `reset --hard` or
 *   `gc --prune=now` in the trial's own `.git` cannot move it.
 * - That git dir's index is SEEDED from the template tree before `add -A`.
 *   Unseeded, `add -A` applies `.gitignore` to files the template tracks, and
 *   an edit to a committed `dist/` file vanished from the touched set.
 * - Every parent git call runs with the user's global and system config off
 *   (`./git-env.io.ts`), so a `core.excludesFile` cannot hide a new file.
 * - `add -A` exits non-zero on a nested repo the agent left without a commit.
 *   That is the agent's tree, not a fault: the touched set says `unstaged`,
 *   and a scorer must not score it.
 * - `add -A` skips ignored files, so the base record also keeps the ignored
 *   entries present before the agent, and the touched set counts the new ones.
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { makeTmpDir } from "../core/tmp-root.js";
import {
  parseRawDiff,
  ShadowUnhealthyError,
  type RepoTemplate,
  type TouchedSet,
  type TrialBase,
  type Unstaged,
} from "../core/workspace.js";
import { WorkspaceRefusalError } from "../core/world-refusal.js";
import { IDENTITY } from "./git-env.io.js";
import { git, testbud, tryGit, type GitArgs, type GitCall } from "./git.io.js";
import { copyCommit, SnapshotRefusal } from "./snapshot-git.io.js";

/** Stdout of a git call; throws on a non-zero exit. */
const gitText = (call: GitCall, args: GitArgs): string =>
  git(call, args).toString("utf-8");

/** Exit 0 of a git call; its output is not wanted. */
const gitOk = (call: GitCall, args: GitArgs): boolean =>
  tryGit(call, args).status === 0;

/** Stdout of a git call that exits 0, else undefined. */
function gitOut(cwd: string, args: GitArgs): string | undefined {
  const run = tryGit(testbud(cwd), args);
  return run.status === 0 ? run.stdout.toString("utf-8") : undefined;
}

/** The parent's own git dir, on the trial's work tree. */
const shadowOf = (gitDir: string, cwd: string): GitCall => ({
  ...testbud(cwd),
  apart: { gitDir, workTree: cwd },
});

/** Resolve `ref` of the repository at `dir` to a commit SHA, or undefined. */
export function resolveCommit(dir: string, ref: string): string | undefined {
  return gitOut(dir, [
    "rev-parse",
    "--verify",
    "--quiet",
    `${ref}^{commit}`,
  ])?.trim();
}

/** The text of `path` in commit `sha`, or undefined when it is not a file there. */
export function showFile(
  top: string,
  sha: string,
  path: string,
): string | undefined {
  return gitOut(top, ["show", `${sha}:${path}`]);
}

/** The real path of the top of the work tree at `dir`, or undefined. */
export function workTreeTop(dir: string): string | undefined {
  if (!existsSync(dir)) return undefined;
  const top = gitOut(dir, ["rev-parse", "--show-toplevel"])?.trim();
  return top === undefined ? undefined : realpathSync(top);
}

/**
 * Write the stored bytes of `ref` of `dir` into a new temp dir, apply
 * `patch`, commit it as `baseline`. Throws when `ref` is not a commit or the
 * patch does not apply (the caller checks `ref` first and turns that into a
 * refusal), and a {@link WorkspaceRefusalError} when the commit holds a
 * filtered path or a submodule that is not checked out.
 */
export function buildTemplate(opts: {
  readonly dir: string;
  readonly ref: string;
  readonly patch?: string;
}): RepoTemplate {
  const sha = resolveCommit(opts.dir, opts.ref);
  if (sha === undefined) {
    throw new Error(`${opts.ref} is not a commit in ${opts.dir}`);
  }
  const root = makeTmpDir("workspace");
  try {
    copyCommit(opts.dir, sha, root);
    return { root, sha, tree: commitBaseline(root, opts.patch) };
  } catch (e) {
    rmSync(root, { recursive: true, force: true });
    if (e instanceof SnapshotRefusal)
      throw new WorkspaceRefusalError(e.refusal);
    throw e;
  }
}

/** `git init`, apply the patch, one commit; returns its tree id. */
function commitBaseline(root: string, patch: string | undefined): string {
  const call = testbud(root);
  git(call, ["init", "-q"]);
  if (patch !== undefined && patch !== "") {
    const apply = ["apply", "--binary", "--whitespace=nowarn", "-"] as const;
    git(testbud(root, patch), apply);
  }
  git(call, ["add", "-A", "-f"]);
  git(call, ["commit", "-q", "--no-verify", "-m", "baseline"]);
  return gitText(call, ["rev-parse", "HEAD^{tree}"]).trim();
}

/**
 * Clone the template into `dest` (an empty dir). Objects are copied, never
 * hardlinked, so nothing the agent does to its `.git` reaches the template;
 * the clone has no remote.
 */
export function cloneTemplate(template: RepoTemplate, dest: string): void {
  const call = testbud(dest);
  git(call, ["clone", "-q", "--no-hardlinks", template.root, "."]);
  git(call, ["remote", "remove", "origin"]);
  git(call, ["config", "user.name", IDENTITY.GIT_AUTHOR_NAME]);
  git(call, ["config", "user.email", IDENTITY.GIT_AUTHOR_EMAIL]);
}

/**
 * Record the trial's tree before the agent starts, into `gitDir` (an empty
 * dir beside the trial): a bare git dir whose objects are borrowed from the
 * template, its index seeded from the template tree, then everything in the
 * trial dir staged on top, and the arm's own files forced in past
 * `.gitignore` (an ignored file outside the base would hide every later edit
 * to it). Returns the tree id and the arm-owned paths: each as staged and
 * where writing it lands, since git reports a later edit at either.
 */
export function recordTrialBase(
  template: RepoTemplate,
  at: {
    readonly gitDir: string;
    readonly cwd: string;
    readonly armPaths: readonly string[];
  },
): { readonly baseTree: string; readonly armPaths: readonly string[] } {
  initShadow(at.gitDir, template);
  const shadow = shadowOf(at.gitDir, at.cwd);
  git(shadow, ["read-tree", template.tree]);
  git(shadow, ["add", "-A"]);
  const armPaths = stageArmPaths(shadow, at.armPaths);
  const baseTree = gitText(shadow, ["write-tree"]).trim();
  recordIgnored(at.gitDir, shadow);
  return { baseTree, armPaths };
}

/** Keep the ignored entries present before the agent, beside the base. */
function recordIgnored(gitDir: string, shadow: GitCall): void {
  writeFileSync(
    join(gitDir, IGNORED_AT_BASE),
    ignoredEntries(shadow).join("\0"),
  );
}

/** Where the base record keeps its ignored entries (inside the parent's git dir). */
const IGNORED_AT_BASE = "testbud-ignored-at-base";

/** Ignored untracked entries, a wholly ignored directory as one `dir/` entry. */
function ignoredEntries(shadow: GitCall): readonly string[] {
  const listed = gitText(shadow, [
    "ls-files",
    "-z",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--directory",
  ]);
  return listed.split("\0").filter((p) => p !== "");
}

/** Ignored entries now that were not there at the base (a base without the record counts all). */
function ignoredNew(base: TrialBase, shadow: GitCall): readonly string[] {
  const file = join(base.gitDir, IGNORED_AT_BASE);
  const before = new Set(
    existsSync(file) ? readFileSync(file, "utf-8").split("\0") : [],
  );
  return ignoredEntries(shadow).filter((p) => !before.has(p));
}

/**
 * Where `path` really sits under `cwd`: git refuses a pathspec beyond a link,
 * and an arm may write through a directory link the world tracks (the link
 * check has already kept every such link inside the trial).
 */
function physicalPath(cwd: string, path: string): string {
  const dir = join(cwd, dirname(path));
  if (!existsSync(dir)) return path;
  const parent = realpathSync(dir);
  return relative(realpathSync(cwd), join(parent, basename(path)));
}

/**
 * Where writing `path` lands: every link on the way resolved, the last one
 * included (writing an arm file follows it). `path` itself when nothing is
 * there.
 */
function canonicalPath(cwd: string, path: string): string {
  const full = join(cwd, path);
  if (!existsSync(full)) return path;
  return relative(realpathSync(cwd), realpathSync(full));
}

/**
 * Stage the arm-owned paths even where `.gitignore` hides them, and return
 * each as staged and where writing it lands. A path the arm deleted is
 * already staged as deleted by `add -A`, so only what still exists is added.
 */
function stageArmPaths(
  shadow: GitCall,
  paths: readonly string[],
): readonly string[] {
  const { cwd } = shadow;
  const staged = paths.map((p) => physicalPath(cwd, p));
  const present = staged.filter((p) => entryAt(join(cwd, p)));
  if (present.length > 0) git(shadow, ["add", "-f", "--", ...present]);
  return [...new Set([...staged, ...staged.map((p) => canonicalPath(cwd, p))])];
}

/** Something sits at `path`, a dangling link included. */
function entryAt(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

/** A bare git dir that reads the template's objects through `alternates`. */
function initShadow(gitDir: string, template: RepoTemplate): void {
  git(testbud(gitDir), ["init", "-q", "--bare", "."]);
  mkdirSync(join(gitDir, "objects", "info"), { recursive: true });
  writeFileSync(
    join(gitDir, "objects", "info", "alternates"),
    `${join(template.root, ".git", "objects")}\n`,
  );
}

/**
 * What changed in `cwd` against its base. Rejects only when the shadow git
 * dir itself is broken (a fault of testbud or the machine, not the agent).
 */
export function touchedPaths(base: TrialBase, cwd: string): TouchedSet {
  const shadow = shadowOf(base.gitDir, cwd);
  const add = tryGit(shadow, ["add", "-A", "--ignore-errors"]);
  if (add.status !== 0) assertShadowHealthy(base, cwd, add.stderr);
  const unstaged: Unstaged =
    add.status === 0 ? { kind: "none" } : leftUnstaged(shadow, add.stderr);
  const raw = gitText(shadow, [
    "diff-index",
    "--cached",
    "--no-renames",
    "--raw",
    "-z",
    base.baseTree,
  ]);
  return {
    rows: parseRawDiff(raw),
    unstaged,
    ignoredNew: ignoredNew(base, shadow),
  };
}

/**
 * What a failed `add -A --ignore-errors` left out: the entries still
 * untracked or modified in the shadow (ignored files are not staged on
 * purpose, so not listed). An untracked directory is one entry ending in
 * `/`. Judging them is core's (`carryVerdict`), with the same minimatch as
 * the carry, never git pathspec magic.
 */
function leftUnstaged(shadow: GitCall, stderr: string): Unstaged {
  const listed = gitText(shadow, [
    "ls-files",
    "-z",
    "--others",
    "--modified",
    "--exclude-standard",
    "--directory",
  ]);
  const paths = [...new Set(listed.split("\0").filter((p) => p !== ""))];
  return paths.length > 0
    ? { kind: "paths", paths }
    : { kind: "unknown", detail: stderr.trim() };
}

/**
 * The shadow can still read its base, write an object and lock its index;
 * else throw. The index probe forces a write: a plain refresh with nothing
 * to write exits 0 past a held lock.
 */
function assertShadowHealthy(
  base: TrialBase,
  cwd: string,
  stderr: string,
): void {
  const shadow = shadowOf(base.gitDir, cwd);
  const probe = { ...shadow, input: "probe\n" };
  const readable = gitOk(shadow, ["cat-file", "-e", base.baseTree]);
  const writable = gitOk(probe, ["hash-object", "-w", "--stdin"]);
  const lockable = gitOk(shadow, [
    "update-index",
    "-q",
    "--refresh",
    "--force-write-index",
  ]);
  if (!readable || !writable || !lockable) {
    throw new ShadowUnhealthyError(
      `the trial's base record is broken (${base.gitDir}): ${stderr.trim()}`,
    );
  }
}
