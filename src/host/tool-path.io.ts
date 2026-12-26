/**
 * Where `audit` looks up the tools it asks (`git`, `npm`, `claude`): the user's
 * `PATH` without the directories that belong to the repository being read. A
 * runner such as `npx` or `npm run` puts the project's own `node_modules/.bin`
 * first, and `audit` reports on the machine's tools, not on the project's.
 *
 * Applied once to `process.env.PATH`, so every process the audit starts gets it,
 * one added later included. The servers a user agrees to start are the project's
 * own, so `withUserPath` gives those the untouched `PATH`.
 */
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import {
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

/** What `pathOutside` asks of the machine. */
export interface PathFacts {
  readonly home: string;
  readonly exists: (path: string) => boolean;
  /** The path with its links resolved; itself when it does not exist. */
  readonly real: (path: string) => string;
}

const ancestorsOf = (dir: string): readonly string[] =>
  dirname(dir) === dir ? [dir] : [dir, ...ancestorsOf(dirname(dir))];

const within = (dir: string, path: string): boolean => {
  const rel = relative(dir, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

/**
 * The checkout `place` is in, or `place` itself outside any. None when that
 * would hold the home directory: a home kept in git, or an audit started from
 * it, would take the user's own `~/.local/bin` along.
 */
const projectOf = (place: string, facts: PathFacts): readonly string[] => {
  const top =
    ancestorsOf(place).find((d) => facts.exists(join(d, ".git"))) ?? place;
  return [top, place].filter((d) => !within(d, facts.real(facts.home)));
};

/**
 * `path` without the entries inside the projects of `places` (absolute), the
 * `node_modules/.bin` of any directory above them, and relative entries, which
 * mean a different directory for each process.
 */
export function pathOutside(
  path: string,
  places: readonly string[],
  facts: PathFacts,
): string {
  const both = places.flatMap((p) => [p, facts.real(p)]);
  const projects = both.flatMap((p) => projectOf(p, facts));
  const bins = both
    .flatMap(ancestorsOf)
    .map((d) => join(d, "node_modules", ".bin"));
  const belongs = (dir: string): boolean =>
    projects.some((p) => within(p, dir)) || bins.some((b) => within(b, dir));
  return path
    .split(delimiter)
    .filter((e) => isAbsolute(e) && !belongs(e) && !belongs(facts.real(e)))
    .join(delimiter);
}

const realOrSelf = (path: string): string => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

/** The `PATH` testbud was started with, and the narrowed one it asks tools with. */
interface Paths {
  readonly user: string;
  readonly tools: string;
}

// eslint-disable-next-line functional/no-let -- the one record of the replaced PATH; set only by lookUpToolsOutside.
let paths: Paths | undefined;

const setPath = (path: string): void => {
  // eslint-disable-next-line functional/immutable-data -- the environment is what every child process inherits.
  process.env.PATH = path;
};

/** From here on, look tools up outside the projects of `dirs` and of the current directory. */
export function lookUpToolsOutside(dirs: readonly string[]): void {
  const user = paths?.user ?? process.env.PATH;
  if (user === undefined) return;
  const places = [...dirs, "."].map((d) => resolve(d));
  const facts = { home: homedir(), exists: existsSync, real: realOrSelf };
  paths = { user, tools: pathOutside(user, places, facts) };
  setPath(paths.tools);
}

/** Run `work` with the `PATH` the user started testbud with. One at a time. */
export async function withUserPath<T>(work: () => Promise<T>): Promise<T> {
  if (paths === undefined) return work();
  const { user, tools } = paths;
  setPath(user);
  try {
    return await work();
  } finally {
    setPath(tools);
  }
}
