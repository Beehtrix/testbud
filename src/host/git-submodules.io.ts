/**
 * What changed inside a repository's submodules, read without letting git go
 * into them (`./git.io.ts` keeps it out): git would run `git status` in each
 * under the submodule's own config, which can name a program. Here that
 * `status` is a call of our own, with the submodule's programs set aside too.
 *
 * Whether a change inside a submodule counts is the user's to say
 * (`submodule.<name>.ignore`, `diff.ignoreSubmodules`), as git reads it.
 */
import { existsSync, lstatSync } from "node:fs";
import { join } from "node:path";

import {
  lastValue,
  parseConfig,
  type ConfigEntry,
} from "../core/git-config-programs.js";
import { GIT_ROUTING_VARS } from "../core/git-vars.js";
import { git, gitlinks, topOf, type GitCall } from "./git.io.js";

/** What of a submodule is ignored: git's `--ignore-submodules` values. */
type Ignore = "none" | "untracked" | "dirty" | "all";

/** What a listing left out of the submodules' part. */
export interface SubmoduleChanges {
  /** Changed inside, whatever their commit. */
  readonly changed: readonly string[];
  /** Never listed, a new commit included: the user said `ignore = all`. */
  readonly hidden: ReadonlySet<string>;
}

/** The listing whose submodules are asked about. */
export interface Listing {
  /** Git's default differs: `diff` skips a submodule's untracked files, `status` does not. */
  readonly command: "diff" | "status";
  /** `--ignore-submodules=<ignore>`, which overrules the user's config. */
  readonly ignore?: Ignore;
  /** The listing's own pathspec. */
  readonly pathspec?: readonly string[];
}

const DEFAULT_IGNORE = { diff: "untracked", status: "none" } as const;

const isIgnore = (v: string | undefined): v is Ignore =>
  v === "none" || v === "untracked" || v === "dirty" || v === "all";

const configOf = (
  call: GitCall,
  file: readonly string[] = [],
): readonly ConfigEntry[] =>
  parseConfig(
    git(call, ["config", ...file, "--list", "-z"]).toString("utf-8"),
    "",
  );

/** `path`'s name in `.gitmodules`, which may differ from the path. */
function nameOf(
  modules: readonly ConfigEntry[],
  path: string,
): string | undefined {
  const isPath = (key: string): boolean =>
    key.startsWith("submodule.") && key.endsWith(".path");
  return modules
    .filter((e) => isPath(e.key) && e.value === path)
    .map((e) => e.key.slice("submodule.".length, -".path".length))
    .at(-1);
}

/** How each submodule of `top` is ignored in this listing. */
function ignoreReader(
  call: GitCall,
  top: string,
  { command, ignore }: Listing,
): (path: string) => Ignore {
  if (ignore !== undefined) return () => ignore;
  const file = join(top, ".gitmodules");
  const modules = existsSync(file) ? configOf(call, ["--file", file]) : [];
  const config = configOf(call);
  const general = lastValue(config, "diff.ignoresubmodules");
  return (path) => {
    const name = nameOf(modules, path);
    const key = `submodule.${name ?? ""}.ignore`;
    const said =
      name === undefined
        ? undefined
        : (lastValue(config, key) ?? lastValue(modules, key));
    return [said, general].find(isIgnore) ?? DEFAULT_IGNORE[command];
  };
}

/** Whether a submodule is checked out at `dir`: a folder with its own `.git`. */
const isCheckedOut = (dir: string): boolean =>
  lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true &&
  existsSync(join(dir, ".git"));

/** The call git itself makes in a submodule: no variable that names a repository, and the git dir given. */
const inside = (call: GitCall, dir: string): GitCall => ({
  cwd: dir,
  env: {
    ...Object.fromEntries(
      Object.entries(call.env).filter(([k]) => !GIT_ROUTING_VARS.includes(k)),
    ),
    GIT_DIR: ".git",
  },
  ...(call.timeout === undefined ? {} : { timeout: call.timeout }),
});

/** What a submodule holds beyond the commit it is at. */
interface Dirt {
  readonly modified: boolean;
  readonly untracked: boolean;
}

/** What `git status` lists at `call`: its own rows that count, and the content of its submodules. */
interface Status {
  /** `XY <path>` each, as `--porcelain` prints them. */
  readonly rows: readonly string[];
  readonly inside: readonly Dirt[];
}

/**
 * `ignore = all` hides what a submodule's work tree holds, never a commit
 * already staged: `X`, the index's half of `XY`, still says that one.
 */
function statusOf(call: GitCall): Status {
  const listed = git(call, ["status", "--porcelain", "--no-renames", "-z"]);
  const found = dirtInside(call, { command: "status" });
  const hidden = hiddenIn(found);
  const rows = listed
    .toString("utf-8")
    .split("\0")
    .filter((r) => r !== "" && !(r.startsWith(" ") && hidden.has(r.slice(3))));
  return { rows, inside: found.map((s) => s.dirt) };
}

/** What `git status` finds in the work tree at `call`, its submodules included. */
function dirtOf(call: GitCall): Dirt {
  const { rows, inside: nested } = statusOf(call);
  const isNew = (r: string): boolean => r.startsWith("?? ");
  return {
    modified: rows.some((r) => !isNew(r)) || nested.some((d) => d.modified),
    untracked: rows.some(isNew) || nested.some((d) => d.untracked),
  };
}

interface Found {
  readonly path: string;
  readonly ignore: Ignore;
  readonly dirt: Dirt;
}

/** The submodules whose work tree a listing leaves out altogether. */
const hiddenIn = (found: readonly Found[]): ReadonlySet<string> =>
  new Set(found.filter((s) => s.ignore === "all").map((s) => s.path));

const CLEAN: Dirt = { modified: false, untracked: false };

/** Of `dirt`, what counts under `ignore`. */
function counted(ignore: Ignore, dirt: Dirt): Dirt {
  switch (ignore) {
    case "none":
      return dirt;
    case "untracked":
      return { ...dirt, untracked: false };
    case "dirty":
    case "all":
      return CLEAN;
  }
}

/** Each submodule the listing covers, with what counts of its content. */
function dirtInside(call: GitCall, listing: Listing): readonly Found[] {
  const paths = gitlinks(call, listing.pathspec ?? [":/"]);
  if (paths.length === 0) return [];
  const top = topOf(call);
  const ignoreOf = ignoreReader(call, top, listing);
  return paths.map((path) => {
    const ignore = ignoreOf(path);
    const dir = join(top, path);
    const asked = ignore === "none" || ignore === "untracked";
    const dirt = asked && isCheckedOut(dir) ? dirtOf(inside(call, dir)) : CLEAN;
    return { path, ignore, dirt: counted(ignore, dirt) };
  });
}

/** The submodules' part of a `diff` or `status` listing, which the listing itself left out. */
export function submoduleChanges(
  call: GitCall,
  listing: Listing,
): SubmoduleChanges {
  const found = dirtInside(call, listing);
  return {
    changed: found
      .filter(({ dirt }) => dirt.modified || dirt.untracked)
      .map((s) => s.path),
    hidden: hiddenIn(found),
  };
}

/** The paths of a listing with the submodules' part put in, as git lists them itself. */
export function withSubmodules(
  paths: readonly string[],
  { changed, hidden }: SubmoduleChanges,
): readonly string[] {
  const seen = new Set(paths);
  return [
    ...paths.filter((p) => !hidden.has(p)),
    ...changed.filter((p) => !seen.has(p)),
  ];
}

/** Whether the work tree at `call` differs from its commit: `git status --porcelain` lists anything. */
export function isDirty(call: GitCall): boolean {
  const { modified, untracked } = dirtOf(call);
  return modified || untracked;
}
