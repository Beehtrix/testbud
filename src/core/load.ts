/**
 * What a harness loads in one repository, as its adapter answers it:
 * `PluginLayout.experimental_load`.
 *
 * WHY A FUNCTION. Which file a harness loads often depends on the repository:
 * a root `hooks/hooks.json` runs in a plugin and is an ordinary file anywhere
 * else. A list of paths cannot say that, so core used to conclude it from the
 * list, and concluded wrong.
 */
import type {
  RepositoryInput,
  SurfaceEntry,
  SurfaceRecords,
} from "./surface-source.js";

/**
 * A kind of file a harness loads. A minor release may add one.
 *
 * @beta
 */
export type LoadKind = keyof SurfaceRecords | "hook" | "mcp";

/**
 * One file that declares MCP servers, and what it declares, as written.
 *
 * @beta
 */
export interface McpConfig {
  /** Relative to the repository, with `/` between folders. */
  readonly file: string;
  /**
   * A value by server name. Anything else says that the servers are somewhere
   * this answer does not follow, and then none is called undeclared.
   */
  readonly servers: unknown;
  /**
   * The file is there and the harness cannot parse it: why, for the finding.
   * Absent for a file that is not there, since a build may still write it.
   */
  readonly unparsable?: string;
}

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
  readonly skills: readonly SurfaceEntry[];
  readonly agents: readonly SurfaceEntry[];
  readonly commands: readonly SurfaceEntry[];
  /** Strongest first: of a server two files declare, the first file's starts. */
  readonly mcp: readonly McpConfig[];
}

/**
 * A file the harness could be thought to load and does not.
 *
 * @beta
 */
export interface NotLoadedFile {
  readonly surface: LoadKind;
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
 * Paths by kind, relative to the repository; `.` is its root.
 *
 * @beta
 */
export type PathsByKind = Readonly<
  Record<"skill" | "agent" | "command", readonly string[]>
>;

/**
 * The plugin in one folder of the repository. A minor release may add a kind,
 * which `"~future"` stands for: keep a `default`.
 *
 * @beta
 */
export type PluginAt =
  /** The folder has no manifest. */
  | { readonly kind: "none" }
  /** Its manifest is one the harness refuses, so it brings nothing. */
  | { readonly kind: "refused"; readonly why: string }
  | {
      readonly kind: "plugin";
      /** The files and folders its manifest names. */
      readonly named: PathsByKind;
      /** The files it brings: from its own folders, or those its manifest names. */
      readonly files: PathsByKind;
    }
  | { readonly kind: "~future"; readonly "~unconstructible": never };

/**
 * What {@link Load} is given. A minor release may add a field.
 *
 * @beta
 */
export interface LoadInput extends RepositoryInput {
  /**
   * The kinds asked about: a run that needs only the hooks asks for no skills.
   * The other fields of `listed` are empty, and of your answer not read.
   */
  readonly kinds: readonly LoadKind[];
  /**
   * The default answer: what the layout's files, its folders and the manifest
   * list. An entry you return in no session and not in `notLoaded` is dropped
   * without a word.
   */
  readonly listed: LoadAnswer;
  /**
   * The plugin in a folder of the repository, `""` for the root: for a harness
   * that finds plugins in more places than one. The root's own needs no check
   * for a refusal: testbud drops the `plugin` session of a refused one itself.
   */
  readonly plugin: (folder: string) => PluginAt;
}

/**
 * What the harness loads in a repository. Synchronous, and called more than
 * once in a run. One that throws stops the run: a guess in its place would
 * be a grade for something that may never run.
 *
 * @beta
 */
export type Load = (input: LoadInput) => LoadAnswer;
