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
import { existsSync, readFileSync, realpathSync } from "node:fs";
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
  /**
   * The checkout rooted at a directory: none when it holds no `.git`, and for a
   * linked worktree the main checkout too, since both are one repository.
   */
  readonly checkoutAt: (dir: string) => readonly string[];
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
 * `place` and every checkout around it, less any that holds the home directory:
 * a home kept in git, or an audit started from it, would take the user's own
 * `~/.local/bin` along.
 */
const projectOf = (place: string, facts: PathFacts): readonly string[] => {
  const homes = [facts.home, facts.real(facts.home)];
  return [place, ...ancestorsOf(place).flatMap(facts.checkoutAt)].filter(
    (d) => !homes.some((home) => within(d, home)),
  );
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

/**
 * A linked worktree's `.git` is a file naming its folder inside the main
 * checkout's `.git`, and that folder's `commondir` leads to the latter.
 */
const mainCheckout = (dir: string): readonly string[] => {
  try {
    const link = readFileSync(join(dir, ".git"), "utf-8").trim();
    const own = resolve(dir, link.slice("gitdir: ".length));
    const common = readFileSync(join(own, "commondir"), "utf-8").trim();
    return [dirname(resolve(own, common))];
  } catch {
    return []; // `.git` is a directory, or a submodule's, which has no commondir
  }
};

const checkoutAt = (dir: string): readonly string[] =>
  existsSync(join(dir, ".git"))
    ? [dir, ...mainCheckout(dir).flatMap((d) => [d, realOrSelf(d)])]
    : [];

/** The `PATH` testbud looked tools up in before, and the narrowed one it asks tools with. */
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
  const facts = { home: homedir(), checkoutAt, real: realOrSelf };
  const tools = pathOutside(user, places, facts);
  // An empty PATH means the current directory, so it never becomes one.
  paths = { user, tools: tools === "" ? dirname(process.execPath) : tools };
  // Windows looks in the current directory before PATH unless told not to.
  // eslint-disable-next-line functional/immutable-data -- the environment is what every child process inherits.
  process.env.NoDefaultCurrentDirectoryInExePath = "1";
  setPath(paths.tools);
}

/** Run `work` with the `PATH` from before `lookUpToolsOutside`. One at a time. */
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
