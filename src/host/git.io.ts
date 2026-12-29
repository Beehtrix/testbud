/**
 * The one place testbud starts git (#681; `local/one-git-door` refuses any
 * other). The repository a call runs in may be a stranger's, and its own
 * config can name programs git starts by itself: a file-system monitor, a
 * clean filter, an ssh command. No call made here runs one.
 *
 * Before each call the config git would read is listed (which starts nothing),
 * and every key the REPOSITORY sets that names a program is set aside
 * (`src/core/git-config-programs.ts`). Nothing else changes: the user's own
 * config, `safe.directory`, their ignores, inherited `GIT_*` and lazy fetches
 * work as the caller's environment says.
 *
 * A caller names its environment (`./git-call.io.ts`):
 *
 * - `inherited(cwd)`: this process's, as it is.
 * - `user(cwd)`: the user's config on, every inherited `GIT_*` dropped.
 * - `testbud(cwd)`: the user's config off too (`./git-env.io.ts`).
 *
 * A submodule has its own config, and git drops ours when it goes into one. So
 * no call goes in: `diff` and `status` compare a submodule's commit only, `add`
 * stages it without looking inside, `fetch` does not recurse and `commit` is
 * refused. What changed inside one is `./git-submodules.io.ts`, one call of
 * this module per submodule.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
  parseConfig,
  parseScopedConfig,
  shieldFrom,
  type Setting,
  type Shield,
} from "../core/git-config-programs.js";
import {
  addWithout,
  gitlinksIn,
  outsideSubmodules,
  splitAdd,
} from "../core/git-submodule-args.js";
import {
  apartOptions,
  GitError,
  type GitArgs,
  type GitCall,
  type GitRun,
} from "./git-call.io.js";

export { inherited, testbud, user } from "./git-call.io.js";
export type { GitArgs, GitCall, GitSubcommand } from "./git-call.io.js";

const MAX_BUFFER = 1024 * 1024 * 1024;

/** The bare process. Everything below goes through it with a shield, but the listing that makes one. */
function start(call: GitCall, args: readonly string[]): GitRun {
  const r = spawnSync("git", [...apartOptions(call), ...args], {
    cwd: call.cwd,
    env: call.env,
    input: call.input,
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: MAX_BUFFER,
    ...(call.timeout === undefined ? {} : { timeout: call.timeout }),
  });
  return {
    status: r.status,
    signal: r.signal,
    // A process that never started has no streams.
    stdout: r.error === undefined ? r.stdout : Buffer.alloc(0),
    stderr: r.error === undefined ? r.stderr.toString("utf-8") : "",
    ...(r.error === undefined ? {} : { error: r.error }),
  };
}

/** `env` with `config` read after everything it already passes. */
function withConfig(
  env: Readonly<NodeJS.ProcessEnv>,
  config: readonly Setting[],
): Readonly<NodeJS.ProcessEnv> {
  const from = Number(env["GIT_CONFIG_COUNT"] ?? "0") || 0;
  return {
    ...env,
    ...Object.fromEntries(
      config.flatMap(({ key, value }, i) => [
        [`GIT_CONFIG_KEY_${String(from + i)}`, key],
        [`GIT_CONFIG_VALUE_${String(from + i)}`, value],
      ]),
    ),
    GIT_CONFIG_COUNT: String(from + config.length),
  };
}

/** `ext` out of an inherited allowlist: with one, git reads no `protocol.*` config. */
const withoutExt = (
  env: Readonly<NodeJS.ProcessEnv>,
): Readonly<NodeJS.ProcessEnv> => {
  const allowed = env["GIT_ALLOW_PROTOCOL"];
  if (allowed === undefined) return env;
  const kept = allowed.split(":").filter((p) => p !== "ext");
  return { ...env, GIT_ALLOW_PROTOCOL: kept.join(":") };
};

/** A call whose repository's programs are set aside. */
interface Ready {
  readonly kind: "ready";
  readonly call: GitCall;
  readonly options: readonly string[];
  readonly shield: Shield;
}

/** A call ready to start, or the run that says why it cannot. */
type Prepared = Ready | { readonly kind: "refused"; readonly run: GitRun };

/** Shows whether this git reads config from variables (2.31): it is in the listing or not. */
const PROBE: Setting = { key: "testbud.probe", value: "1" };

const NOT_KNOWN_OPTION = 129;

/** Prepare `call`: list the config it would read, and set aside the repository's programs. */
function prepare(call: GitCall): Prepared {
  // `GIT_CONFIG` names a file for `git config` alone, so the listing would lie.
  const env = Object.fromEntries(
    Object.entries(call.env).filter(([k]) => k !== "GIT_CONFIG"),
  );
  const listing: GitCall = {
    ...call,
    input: "",
    env: withConfig(env, [PROBE]),
  };
  const scoped = ["config", "--list", "--show-scope", "--includes", "-z"];
  const run = start(listing, scoped);
  if (run.status !== 0 && run.status !== NOT_KNOWN_OPTION)
    return { kind: "refused", run };
  const entries = parseScopedConfig(run.stdout.toString("utf-8"));
  if (!entries.some((e) => e.key === PROBE.key)) return prepareOldGit(call);
  const shield = shieldFrom(entries);
  return { kind: "ready", call: shielded(call, shield), options: [], shield };
}

/** `call` with the shield's config after its own, and the shield's variables under its own. */
const shielded = (call: GitCall, shield: Shield): GitCall => ({
  ...call,
  env: withoutExt({ ...shield.env, ...withConfig(call.env, shield.config) }),
});

const TOO_OLD =
  "this git is older than 2.31, so testbud cannot switch off the programs this repository's own git config names";

/**
 * A git before 2.31 reads no config from variables. `-c` reaches it, but cannot
 * spell every key, so a repository that names a program is refused and any
 * other runs with only its hooks off.
 */
function prepareOldGit(call: GitCall): Prepared {
  const local = ["config", "--local", "--list", "--includes", "-z"];
  // Outside a repository this fails, and there is no config of its own.
  const listed = start({ ...call, input: "" }, local).stdout.toString("utf-8");
  const entries = parseConfig(listed, "local");
  const shield = shieldFrom(entries);
  const unread = entries.some((e) => e.key === "extensions.worktreeconfig");
  const why = unread ? ["extensions.worktreeConfig"] : shield.keys;
  if (why.length > 0)
    return { kind: "refused", run: refusal(`${TOO_OLD}: ${why.join(", ")}`) };
  const options = shield.config.flatMap((c) => ["-c", `${c.key}=${c.value}`]);
  return {
    kind: "ready",
    call: { ...call, env: withoutExt(call.env) },
    options,
    shield,
  };
}

/** A call testbud does not make, ended as git ends a failure. */
const refusal = (why: string): GitRun => ({
  status: 128,
  signal: null,
  stdout: Buffer.alloc(0),
  stderr: `fatal: ${why}\n`,
});

const LIST_INDEX: GitArgs = ["ls-files", "-s", "-z", "--full-name", "--"];

/** The submodules (gitlinks) of the call's index under `pathspec`, from the top of the work tree. */
export const gitlinks = (
  call: GitCall,
  pathspec: readonly string[],
): readonly string[] =>
  gitlinksIn(git({ ...call, input: "" }, [...LIST_INDEX, ...pathspec]));

const SHOW_TOP: GitArgs = ["rev-parse", "--show-toplevel"];

const pathIn = (said: Buffer): string =>
  said.toString("utf-8").replace(/\n$/, "");

/** Top of the work tree, as git names it. */
export const topOf = (call: GitCall): string => pathIn(git(call, SHOW_TOP));

/** The submodules git would go into, from the top of the work tree, or the run that failed to say. */
type CheckedOut =
  | {
      readonly kind: "found";
      readonly top: string;
      readonly links: readonly string[];
    }
  | { readonly kind: "failed"; readonly run: GitRun };

/** The submodules under `pathspec` that are checked out: git goes into no other. */
function checkedOut(call: GitCall, pathspec: readonly string[]): CheckedOut {
  const said = tryGit(call, SHOW_TOP);
  if (said.status !== 0) return { kind: "failed", run: said };
  const top = pathIn(said.stdout);
  const run = tryGit(call, [...LIST_INDEX, ...pathspec]);
  if (run.status !== 0) return { kind: "failed", run };
  const links = gitlinksIn(run.stdout);
  return {
    kind: "found",
    top,
    links: links.filter((p) => existsSync(join(top, p, ".git"))),
  };
}

/**
 * `add` in two calls. Going over a submodule, git asks it for its status; so
 * the checked-out ones are left out, and `update-index`, which reads only the
 * commit a submodule is at, stages that.
 */
function tryAdd(ready: Ready, call: GitCall, args: GitArgs): GitRun {
  const subs = checkedOut(call, splitAdd(args).pathspec);
  if (subs.kind === "failed") return subs.run;
  if (subs.links.length === 0) return startReady(ready, args);
  const added = startReady(ready, addWithout(args, subs.links));
  const input = subs.links.join("\0");
  const stage: GitCall = { ...call, cwd: subs.top, input };
  const staged = tryGit(stage, ["update-index", "--add", "-z", "--stdin"]);
  return added.status === 0 ? staged : added;
}

/** `commit` asks every submodule for its status, and no option stops it. */
function tryCommit(ready: Ready, call: GitCall, args: GitArgs): GitRun {
  const subs = checkedOut(call, [":/"]);
  if (subs.kind === "failed") return subs.run;
  return subs.links.length === 0
    ? startReady(ready, args)
    : refusal(
        `testbud does not commit in a repository with a submodule checked out: ${subs.links.join(", ")}`,
      );
}

const startReady = (ready: Ready, args: readonly string[]): GitRun =>
  start(ready.call, [...ready.options, ...args]);

/** Run git; how it ended. Never throws for a failure of git. */
export function tryGit(call: GitCall, args: GitArgs): GitRun {
  const ready = prepare(call);
  if (ready.kind === "refused") return ready.run;
  switch (args[0]) {
    case "add":
      return tryAdd(ready, call, args);
    case "commit":
      return tryCommit(ready, call, args);
    default:
      return startReady(ready, outsideSubmodules(args));
  }
}

/** Run git; its stdout. Throws on a non-zero exit, or when git did not start. */
export function git(call: GitCall, args: GitArgs): Buffer {
  const run = tryGit(call, args);
  if (run.error !== undefined) throw run.error;
  if (run.status !== 0) throw new GitError(args, run);
  return run.stdout;
}

/** The keys of the repository's own config a call sets aside, for a message that says what was not run. */
export function programsSetAside(call: GitCall): readonly string[] {
  const ready = prepare(call);
  return ready.kind === "ready" ? ready.shield.keys : [];
}
