/**
 * What Claude Code reads from the folders a plugin has at its root: `skills/`,
 * `agents/`, `commands/` and `hooks/`.
 *
 * It reads them only of a plugin (2.1.358, held by
 * `../../loading-oracle.binary.test.ts`). In any other repository an `agents/`
 * is a folder like `docs/`, so what is in it is reported and never graded. The
 * root is a plugin when it has a manifest, its own or the vendor-neutral one,
 * or when a marketplace lists the root itself. A marketplace file alone says
 * nothing: its plugins are mostly in other folders. A root the repository's
 * owner names is read whether or not the repository is a plugin.
 *
 * 🔴 NO `remeda` HERE: a compiled hook loads the layout this is part of.
 */
import { posix } from "node:path";

import type {
  Load,
  LoadAnswer,
  LoadInput,
  RepositoryInput,
  SessionLoad,
  SurfaceEntry,
} from "../../entries/harness/kit.js";
import { pluginMcp } from "./mcp-servers.js";
import { claudeCodeSkillDepth, dropIns, type Split } from "./skill-depth.js";
import {
  hasManifest,
  listedByManifest,
  listedByMarketplaces,
} from "./skill-paths.js";

/** The kinds that are an entry each, with where the layout and a session hold them. */
const SURFACES = [
  { kind: "skill", field: "skills" },
  { kind: "agent", field: "agents" },
  { kind: "command", field: "commands" },
] as const;
type Surface = (typeof SURFACES)[number];

const SKILL_FILE = "SKILL.md";

/** The folders of one kind, a plugin's or the project's own. */
const dirsOf = (
  { layout }: LoadInput,
  { kind }: Surface,
  scope: "project" | "plugin",
): readonly string[] =>
  (layout.surfaces[kind] ?? [])
    .filter((f) => f.scope === scope)
    .map(({ dir }) => dir);

const isUnder =
  (path: string) =>
  (dir: string): boolean =>
    path.startsWith(`${dir}/`);

/** Whether the repository itself is a plugin, by its own word or a marketplace's. */
const isPlugin = (
  input: RepositoryInput,
  plugins: readonly string[],
): boolean =>
  hasManifest(input, "") ||
  plugins.includes(".") ||
  input.pluginBy !== undefined;

/** A file, and the plugin folder it is in. */
interface Placed {
  readonly path: string;
  readonly dir: string;
}

/** Whether it is in a plugin of its own below `dir`: listed, or with a manifest. */
const isInPluginOf = (
  input: LoadInput,
  plugins: readonly string[],
  { path, dir }: Placed,
): boolean =>
  plugins.some(isUnder(path)) ||
  posix
    .relative(dir, posix.dirname(path))
    .split("/")
    .map((_, n, folders) => posix.join(dir, ...folders.slice(0, n + 1)))
    .some((folder) => hasManifest(input, folder));

/**
 * Whether it is a file of the project's own folder under its other name: a link
 * the lister followed and counted once. A copy is listed at both paths, so the
 * project's own path is among the listed ones and this one is just a copy.
 */
const isProjectFile = (
  input: LoadInput,
  surface: Surface,
  { path, dir }: Placed,
): boolean =>
  dirsOf(input, surface, "project")
    .map((own) => posix.join(own, posix.relative(dir, path)))
    .some(
      (own) =>
        !input.listed.project[surface.field].some((e) => e.path === own) &&
        input.repo.read(own) !== null,
    );

const whyLeft = (what: string, { layout }: RepositoryInput): string =>
  `Claude Code reads ${what} only in a plugin, and this repository is none: add ${layout.manifests.map((m) => m.path).join(" or ")}, or set "roots": ["."] for ${layout.name} in .testbudrc.json to have it read anyway`;

/** The plugin folder `path` is in, when that folder alone makes it load. */
function pluginFolderOf(
  path: string,
  surface: Surface,
  input: LoadInput,
): string | undefined {
  const { plugins } = listedByMarketplaces(input);
  return dirsOf(input, surface, "plugin")
    .filter(isUnder(path))
    .slice(0, 1)
    .find(
      (dir) =>
        !isInPluginOf(input, plugins, { path, dir }) &&
        !isProjectFile(input, surface, { path, dir }),
    );
}

/**
 * `split` in a repository that is no plugin: what only a plugin's folder has
 * loads for nobody.
 */
function inNoPlugin(split: Split, surface: Surface, input: LoadInput): Split {
  const isProjects = new Set(split.project.map((e) => e.path));
  const judged = split.plugin.map((entry) => ({
    entry,
    dir: isProjects.has(entry.path)
      ? undefined
      : pluginFolderOf(entry.path, surface, input),
  }));
  const left = judged.flatMap(({ entry, dir }) =>
    dir === undefined
      ? []
      : [
          {
            surface: surface.kind,
            entry,
            why: whyLeft(`${dir}/`, input),
          },
        ],
  );
  return {
    project: split.project,
    plugin: judged.filter((j) => j.dir === undefined).map((j) => j.entry),
    notLoaded: [...split.notLoaded, ...left],
  };
}

/** `split` in a plugin: what its manifest lists out of the project's folder is the plugin's too. */
function inPlugin(split: Split, { kind }: Surface, input: LoadInput): Split {
  const listed = listedByManifest(input, "", kind);
  const shared = split.project.filter(({ path }) =>
    listed.some((dir) => dir === path || isUnder(path)(dir)),
  );
  return { ...split, plugin: [...split.plugin, ...shared] };
}

/** Whether an installed plugin offers the `SKILL.md` at its root. */
const isRootSkillLoaded = (input: LoadInput): boolean => {
  const named = [
    ...listedByManifest(input, ""),
    ...listedByMarketplaces(input).skills,
  ];
  return named.length > 0
    ? named.includes(".")
    : dirsOf(input, SURFACES[0], "plugin").every(
        (dir) => input.repo.files(dir).length === 0,
      );
};

/**
 * `split` with the `SKILL.md` at the root only where a person has it. A plugin
 * offers it when it has no `skills/` folder, or when its manifest names the
 * root. In any other repository no session does, so it stands for a folder that
 * is one skill, which is said of one with no other skill (2.1.358, held by
 * `../../loading-oracle.binary.test.ts`).
 */
function rootSkillIn(split: Split, isOfPlugin: boolean, input: LoadInput) {
  const isRoot = ({ path }: SurfaceEntry): boolean => path === SKILL_FILE;
  const isOther = (entry: SurfaceEntry): boolean => !isRoot(entry);
  const root = [...split.project, ...split.plugin].filter(isRoot).slice(0, 1);
  const others = {
    project: split.project.filter(isOther),
    plugin: split.plugin.filter(isOther),
  };
  const isKept = isOfPlugin
    ? isRootSkillLoaded(input)
    : [...others.project, ...others.plugin].length === 0;
  if (isKept)
    return { ...split, ...others, plugin: [...root, ...others.plugin] };
  const why = `Claude Code offers a ${SKILL_FILE} at the root only of a plugin that has no skills folder: move it to a folder of its own beside the other skills`;
  const left = root.map((entry) => ({ surface: "skill" as const, entry, why }));
  return { ...others, notLoaded: [...split.notLoaded, ...left] };
}

/** One kind, as Claude Code loads it. */
function splitOf(surface: Surface, input: LoadInput): Split {
  const { project, plugin, notLoaded } = input.listed;
  const listed: Split = {
    project: project[surface.field],
    plugin: plugin?.[surface.field] ?? [],
    notLoaded: notLoaded.filter((n) => n.surface === surface.kind),
  };
  const reached =
    surface.kind === "skill"
      ? claudeCodeSkillDepth(listed, input)
      : {
          ...listed,
          project: [...listed.project, ...ofDropIns(surface, input)],
        };
  const isOfPlugin = isPlugin(input, listedByMarketplaces(input).plugins);
  const split = isOfPlugin
    ? inPlugin(reached, surface, input)
    : inNoPlugin(reached, surface, input);
  return surface.kind === "skill"
    ? rootSkillIn(split, isOfPlugin, input)
    : split;
}

/**
 * The agents or commands a plugin put whole into `.claude/skills/` brings. A
 * `SKILL.md` among its commands is offered as a skill, among its agents as one.
 */
const ofDropIns = (
  surface: Surface,
  input: LoadInput,
): readonly SurfaceEntry[] =>
  dropIns(input)
    .flatMap((root) =>
      dirsOf(input, surface, "plugin").map((dir) => posix.join(root, dir)),
    )
    .flatMap((dir) => input.repo.files(dir))
    .filter((path) => path.endsWith(".md"))
    .filter(
      (path) =>
        surface.kind !== "command" || posix.basename(path) !== SKILL_FILE,
    )
    .map((path) => ({ path }));

const NONE: SessionLoad = {
  hooks: [],
  skills: [],
  agents: [],
  commands: [],
  mcp: [],
};

/** The skills, agents and commands asked about, in both sessions. */
function surfacesIn(input: LoadInput): LoadAnswer {
  const splits = SURFACES.filter(({ kind }) => input.kinds.includes(kind)).map(
    (surface) => ({ field: surface.field, split: splitOf(surface, input) }),
  );
  const session = (of: "project" | "plugin"): SessionLoad => ({
    ...NONE,
    ...Object.fromEntries(splits.map(({ field, split }) => [field, split[of]])),
  });
  return {
    project: session("project"),
    plugin: session("plugin"),
    notLoaded: splits.flatMap(({ split }) => split.notLoaded),
  };
}

/**
 * The hooks. A plugin's are the manifest's own, every file it names and
 * `hooks/hooks.json`, all together; a session in the repository runs the
 * settings' alone (2.1.358, held by `./hook-loading.binary.test.ts`).
 */
function hooksIn(input: LoadInput): LoadAnswer {
  const { plugin, project, notLoaded } = input.listed;
  const isRead =
    isPlugin(input, listedByMarketplaces(input).plugins) ||
    input.roots.includes(".");
  if (isRead || plugin === undefined) return input.listed;
  const left = plugin.hooks.map(({ file }) => ({
    surface: "hook" as const,
    entry: { path: file },
    why: whyLeft(file, input),
  }));
  return { project, notLoaded: [...notLoaded, ...left] };
}

/** The MCP servers: `project`'s own file, and a plugin's when it is one. */
const mcpIn = (input: LoadInput): Pick<LoadAnswer, "project" | "plugin"> => ({
  project: { ...NONE, mcp: input.listed.project.mcp },
  ...(isPlugin(input, listedByMarketplaces(input).plugins)
    ? { plugin: { ...NONE, mcp: pluginMcp(input) } }
    : {}),
});

/** What Claude Code loads in a repository, for `experimental_load`. */
export const claudeCodeLoad: Load = (input) => {
  const surfaces = surfacesIn(input);
  const hooks: LoadAnswer = input.kinds.includes("hook")
    ? hooksIn(input)
    : { project: NONE, notLoaded: [] };
  const mcp = input.kinds.includes("mcp") ? mcpIn(input) : { project: NONE };
  const plugin = {
    ...(surfaces.plugin ?? NONE),
    hooks: hooks.plugin?.hooks ?? [],
    mcp: mcp.plugin?.mcp ?? [],
  };
  return {
    project: {
      ...surfaces.project,
      hooks: hooks.project.hooks,
      mcp: mcp.project.mcp,
    },
    ...(Object.values(plugin).some((held) => held.length > 0)
      ? { plugin }
      : {}),
    notLoaded: [...hooks.notLoaded, ...surfaces.notLoaded],
  };
};
