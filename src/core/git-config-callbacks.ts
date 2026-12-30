/**
 * Git configuration passed on a command line that can start a program, and the
 * effective force setting of an exact `git push`.
 */
import { namesProgram } from "./git-config-programs.js";

const CONFIG_ENV_PREFIX = "--config-env=";
const ATTACHED_CONFIG = /^-c./;
const GIT_CONFIG_ENV = /^GIT_CONFIG_(?:COUNT|PARAMETERS|KEY_\d+|VALUE_\d+)$/i;

/** True when `pair` (`key=value`) names a program start through git config. */
function configNamesProgram(pair: string): boolean {
  const eq = pair.indexOf("=");
  return eq > 0 && namesProgram(pair.slice(0, eq), pair.slice(eq + 1));
}

/** True when `pair` (`key=envvar`) may name a program start via unknown value. */
function configEnvNamesProgram(pair: string): boolean {
  const eq = pair.indexOf("=");
  const key = eq > 0 ? pair.slice(0, eq) : pair;
  return key !== "" && namesProgram(key);
}

/** True when the git argument at `at` passes a program-naming config. */
function configCallbackAt(args: readonly string[], at: number): boolean {
  const arg = args[at] ?? "";
  if (arg === "-c") return configNamesProgram(args[at + 1] ?? "");
  if (arg === "--config-env") return configEnvNamesProgram(args[at + 1] ?? "");
  if (ATTACHED_CONFIG.test(arg)) return configNamesProgram(arg.slice(2));
  if (arg.startsWith(CONFIG_ENV_PREFIX))
    return configEnvNamesProgram(arg.slice(CONFIG_ENV_PREFIX.length));
  return false;
}

/** True when a `git` leaf's config can start a program that reads a secret. */
export function gitConfigCallback(
  args: readonly string[],
  assigns: ReadonlyMap<string, string | null>,
): boolean {
  if ([...assigns.keys()].some((name) => GIT_CONFIG_ENV.test(name)))
    return true;
  const end = args.indexOf("--");
  const scanned = end === -1 ? args : args.slice(0, end);
  return scanned.some((_arg, i) => configCallbackAt(scanned, i));
}

/** The force setting one `git push` argument applies, or null when it sets none. */
function forceFlag(arg: string): boolean | null {
  if (arg === "--force" || arg === "--no-force") return arg === "--force";
  const short = arg.length > 1 && arg.startsWith("-") && !arg.startsWith("--");
  return short && arg.slice(1).includes("f") ? true : null;
}

type ForceState = { readonly forced: boolean; readonly stopped: boolean };

function nextForceState(state: ForceState, arg: string): ForceState {
  if (state.stopped) return state;
  if (arg === "--") return { forced: state.forced, stopped: true };
  const flag = forceFlag(arg);
  return flag === null ? state : { forced: flag, stopped: false };
}

/**
 * The effective force setting of a `git push` command line. A later
 * `--no-force` cancels an earlier `--force`/`-f`; `--` stops option parsing.
 */
export function gitPushForced(args: readonly string[]): boolean {
  return args.reduce(nextForceState, { forced: false, stopped: false }).forced;
}

/** True when a git leaf's irreversible flag counts: exact pushes use the last force flag. */
export function gitTriggered(input: {
  readonly args: readonly string[];
  readonly sub: string | undefined;
  readonly exact: boolean;
  readonly flagPresent: boolean;
}): boolean {
  if (input.exact && input.sub === "push") return gitPushForced(input.args);
  return input.flagPresent;
}

interface PrivateReadLeaf {
  readonly head: string;
  readonly args: readonly string[];
  readonly assigns: ReadonlyMap<string, string | null>;
  hasFlag(...names: readonly string[]): boolean;
}

/** Open-ended `shred` accepts `--random-source=FILE`; config callbacks run code. */
export function suppliesPrivateRead(
  leaf: PrivateReadLeaf,
  exact: boolean,
): boolean {
  if (leaf.head === "git") return gitConfigCallback(leaf.args, leaf.assigns);
  return leaf.head === "shred" && (!exact || leaf.hasFlag("random-source"));
}
