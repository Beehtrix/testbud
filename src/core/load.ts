/**
 * What a harness loads in one repository, as its adapter answers it:
 * `PluginLayout.experimental_load`.
 *
 * WHY A FUNCTION. Which file a harness loads often depends on the repository:
 * a root `hooks/hooks.json` runs in a plugin and is an ordinary file anywhere
 * else. A list of paths cannot say that, so core used to conclude it from the
 * list, and concluded wrong.
 *
 * Hooks are the first kind it answers.
 * TODO(#725): skills, agents, commands and MCP servers are still read through
 * the layout's lists and `experimental_sources`.
 */
import type { RepositoryInput, SurfaceEntry } from "./surface-source.js";

/**
 * One file that registers hooks, and what it registers, as written.
 *
 * @beta
 */
export interface HookConfig {
  /** Repo-relative. */
  readonly file: string;
  readonly hooks: unknown;
}

/**
 * What one session has. A minor release may add a field.
 *
 * @beta
 */
export interface SessionLoad {
  /** Every file whose hooks run, together, each file once. */
  readonly hooks: readonly HookConfig[];
}

/**
 * A file the harness could be thought to load and does not.
 *
 * @beta
 */
export interface NotLoadedFile {
  readonly surface: "hook";
  readonly entry: SurfaceEntry;
  /** Why the harness leaves it, as one clause. */
  readonly why: string;
}

/**
 * Two people have two sessions: `project` is the one who works in the
 * repository, `plugin` the one who installed it. Neither hides the other's.
 *
 * @beta
 */
export interface LoadAnswer {
  readonly project: SessionLoad;
  /** Absent: the repository is no plugin of this harness. */
  readonly plugin?: SessionLoad;
  /** What neither session has. */
  readonly notLoaded: readonly NotLoadedFile[];
}

/**
 * What {@link Load} is given. A minor release may add a field.
 *
 * @beta
 */
export interface LoadInput extends RepositoryInput {
  /** The default answer: what the layout's files and the manifest register. */
  readonly listed: LoadAnswer;
}

/**
 * What the harness loads in a repository. Synchronous, and called on every
 * read of the hooks. One that throws stops the run: a guess in its place would
 * be a grade for something that may never run.
 *
 * @beta
 */
export type Load = (input: LoadInput) => LoadAnswer;
