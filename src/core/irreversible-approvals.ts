/**
 * DETECTOR: the Bash commands a skill's `allowed-tools:` pre-approves in advance
 * that cannot be undone.
 *
 * `allowed-tools:` is a PRE-APPROVAL (see `./lethal-trifecta.ts`): while the
 * skill is active the listed commands run without a permission prompt. A grant
 * narrowed to `Bash(rm -rf:*)` or `Bash(git push --force:*)` therefore lets the
 * agent destroy files or remote history with nobody asked. The lethal-trifecta
 * check does not say so: `rm` deletes, it does not read a secret or send data
 * out, so it is not one of the three legs.
 *
 * The reading is done by the Bash effect classifier (`./bash-effects.ts`): the
 * pattern inside `Bash(…)` is turned into the command prefix it approves
 * (`rm -rf:*` → `rm -rf`) and parsed to its leaves, so wrappers (`sudo rm -rf`,
 * `env X=1 git push --force`), short/long flags (`-f`/`--force`, `--hard`) and
 * quoting are read as Bash reads them instead of by a regex.
 *
 * What it flags (`IrreversibleKind`):
 *  - `delete-files` — `rm`, `rmdir`, `unlink`, `shred`, and `git clean` with
 *    force (`-f`/`--force`), which removes untracked files for good;
 *  - `force-push` — `git push` with `--force`/`-f` (not `--force-with-lease`);
 *  - `reset-hard` — `git reset --hard`;
 *  - `drop-database` — `DROP`/`TRUNCATE` passed to a SQL client (`psql`,
 *    `mysql`, `mariadb`, `sqlite3`).
 *
 * What it stays silent on: a bare `Bash` (no restriction — lethal-trifecta
 * already names it as a leg tool), a grant whose pattern names no irreversible
 * command (`Bash(git status:*)`), and anything the classifier cannot read — a
 * miss is a false negative, never a false alarm. The rule built on this is in
 * the `experimental` group: off by default, never in the audit score.
 */
import { shellEffects, type NormalizedLeaf } from "./bash-effects.js";
import type { AllowedToolEntry } from "./allowed-tools.js";
import { restriction } from "./whole-grant.js";

/** What a pre-approved command destroys. */
export type IrreversibleKind =
  | "delete-files"
  | "force-push"
  | "reset-hard"
  | "drop-database";

/** One `allowed-tools:` entry that pre-approves a command that cannot be undone. */
export interface IrreversibleApproval {
  /** The entry as written, e.g. `Bash(rm -rf:*)`. */
  readonly entry: string;
  readonly kind: IrreversibleKind;
  /** The deed, in the words a finding prints: "deletes files". */
  readonly what: string;
}

const WHAT: Readonly<Record<IrreversibleKind, string>> = {
  "delete-files": "deletes files",
  "force-push": "force-pushes, which can overwrite remote history",
  "reset-hard": "resets hard, which discards uncommitted work",
  "drop-database": "drops or truncates database objects",
};

/** Programs that delete what they are given. */
const DELETE_HEADS: ReadonlySet<string> = new Set([
  "rm",
  "rmdir",
  "unlink",
  "shred",
]);

/** Clients that run SQL given on the command line. */
const SQL_HEADS: ReadonlySet<string> = new Set([
  "psql",
  "mysql",
  "mariadb",
  "sqlite3",
]);

/** SQL that removes schema or rows for good. */
const SQL_DESTRUCTIVE = /\b(?:DROP|TRUNCATE)\b/i;

/** The Bash tool's name in Claude Code's `allowed-tools` vocabulary. */
const BASH_TOOL = "Bash";

/** Global git options that take a value before the subcommand (`git -C dir push`). */
const GIT_VALUE_OPTIONS: ReadonlySet<string> = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env",
  "--",
]);

/** The approved command prefix of a `Bash(…)` pattern, or "" when it is unrestricted. */
function commandPrefix(pattern: string): string {
  const bare = pattern.replace(/^["']|["']$/g, "").trim();
  if (bare === "" || bare === "*" || bare === ":*") return "";
  return bare.replace(/:\*$/, "").replace(/ \*$/, "").trim();
}

/** The git subcommand of a leaf's args, skipping global options and their values. */
function gitSubcommand(args: readonly string[]): string | undefined {
  const scan = args.reduce<{ skip: boolean; found: string | undefined }>(
    (acc, arg) => {
      if (acc.found !== undefined || acc.skip)
        return { skip: false, found: acc.found };
      if (GIT_VALUE_OPTIONS.has(arg)) return { skip: true, found: acc.found };
      return arg.startsWith("-") ? acc : { skip: false, found: arg };
    },
    { skip: false, found: undefined },
  );
  return scan.found;
}

/** The git subcommands that cannot be undone, and the flag that makes it so. */
const GIT_IRREVERSIBLE: Readonly<
  Record<
    string,
    { readonly kind: IrreversibleKind; readonly flags: readonly string[] }
  >
> = {
  push: { kind: "force-push", flags: ["force", "f"] },
  reset: { kind: "reset-hard", flags: ["hard"] },
  clean: { kind: "delete-files", flags: ["force", "f"] },
};

/** What a `git` leaf destroys, or null. */
function gitKind(leaf: NormalizedLeaf): IrreversibleKind | null {
  const sub = gitSubcommand(leaf.args);
  const rule = sub === undefined ? undefined : GIT_IRREVERSIBLE[sub];
  return rule !== undefined && leaf.hasFlag(...rule.flags) ? rule.kind : null;
}

/** What running one leaf destroys, or null when it is not one of the four. */
function kindOfLeaf(leaf: NormalizedLeaf): IrreversibleKind | null {
  if (DELETE_HEADS.has(leaf.head)) return "delete-files";
  if (leaf.head === "git") return gitKind(leaf);
  return SQL_HEADS.has(leaf.head) && SQL_DESTRUCTIVE.test(leaf.args.join(" "))
    ? "drop-database"
    : null;
}

/** What running the approved command prefix destroys, or null. */
function kindOfCommand(command: string): IrreversibleKind | null {
  const kinds = shellEffects(command).flatMap((e) =>
    e.kind === "leaf" ? [kindOfLeaf(e.leaf)] : [],
  );
  return kinds.find((k) => k !== null) ?? null;
}

/**
 * True when a `Bash(…)` restriction pattern pins a command that can only
 * destroy — it neither reads private data nor sends data out, so it supplies
 * none of the lethal-trifecta legs (`rm -rf`, `git reset --hard`). A force
 * push is NOT here: it sends repository data to a remote.
 */
export function destroysWithoutReading(pattern: string): boolean {
  const kind = kindOfCommand(commandPrefix(pattern));
  return kind === "delete-files" || kind === "reset-hard";
}

/**
 * The `allowed-tools:` entries that pre-approve a command that cannot be undone,
 * in the order they were written. Empty for a bare `Bash` and for any pattern
 * the classifier cannot read.
 */
export function irreversibleApprovals(
  entries: readonly AllowedToolEntry[],
): readonly IrreversibleApproval[] {
  return entries.flatMap((entry) => {
    if (entry.tool !== BASH_TOOL) return [];
    const pattern = restriction(entry.raw);
    if (pattern === null) return [];
    const kind = kindOfCommand(commandPrefix(pattern));
    return kind === null ? [] : [{ entry: entry.raw, kind, what: WHAT[kind] }];
  });
}
