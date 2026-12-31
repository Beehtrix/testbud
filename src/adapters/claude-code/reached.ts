/**
 * What the plugins put whole into `.claude/skills/` bring to a session, and what
 * a `SKILL.md` makes of a commands folder: `listed` before it is asked whether
 * the repository itself is a plugin (`./plugin-folders.ts`).
 *
 * 🔴 NO `remeda` HERE: a compiled hook loads the layout this is part of.
 */
import { posix } from "node:path";

import type {
  LoadInput,
  NotLoadedFile,
  SurfaceEntry,
} from "../../entries/harness/kit.js";
import { inCommands } from "./command-skills.js";
import {
  claudeCodeSkillDepth,
  dropIns,
  oncePerPath,
  type Split,
} from "./skill-depth.js";
import { filesOfPlugin, listedByManifest } from "./skill-paths.js";

/** The kinds that are an entry each, with where the layout and a session hold them. */
export const SURFACES = [
  { kind: "skill", field: "skills" },
  { kind: "agent", field: "agents" },
  { kind: "command", field: "commands" },
] as const;
export type Surface = (typeof SURFACES)[number];

const SKILL_FILE = "SKILL.md";

/** The folders of one kind, a plugin's or the project's own. */
export const dirsOf = (
  { layout }: LoadInput,
  { kind }: Surface,
  scope: "project" | "plugin",
): readonly string[] =>
  (layout.surfaces[kind] ?? [])
    .filter((f) => f.scope === scope)
    .map(({ dir }) => dir);

const asEntry = (path: string): SurfaceEntry => ({ path });

/** The files in the plugin folders of one kind below `root`, whatever a manifest says. */
const inOwnFolders = (
  input: LoadInput,
  surface: Surface,
  root: string,
): readonly string[] =>
  dirsOf(input, surface, "plugin")
    .flatMap((dir) => input.repo.files(posix.join(root, dir)))
    .filter((path) => path.endsWith(".md"));

/**
 * The commands folder of the plugin at `root`, by what each file is there. One
 * with no manifest (a marketplace names it, or the neutral `plugin.json`) has
 * its own folders.
 */
const commandsOf = (input: LoadInput, root: string) =>
  inCommands(
    input.plugin(root).kind === "none"
      ? inOwnFolders(input, SURFACES[2], root)
      : filesOfPlugin(input, root, "command"),
    listedByManifest(input, root, "command"),
  );

/** The skills in the commands folders of the plugins: the root's own, when it is one, and those inside. */
const skillsAsCommands = (input: LoadInput, isReadAsPlugin: boolean) => ({
  project: dropIns(input)
    .flatMap((root) => commandsOf(input, root).folders)
    .map(asEntry),
  plugin: isReadAsPlugin ? commandsOf(input, "").folders.map(asEntry) : [],
});

/** The files of a plugin inside `.claude/skills/` that is refused, each with the reason. */
const refusedInside = (
  surface: Surface,
  input: LoadInput,
): readonly NotLoadedFile[] =>
  dropIns(input).flatMap((root) => {
    const at = input.plugin(root);
    // A SKILL.md there makes the folder a skill, and the rest its material.
    if (
      at.kind !== "refused" ||
      input.repo.read(`${root}/${SKILL_FILE}`) !== null
    )
      return [];
    return inOwnFolders(input, surface, root).map((path) => ({
      surface: surface.kind,
      entry: { path },
      why: at.why,
    }));
  });

/** The skills, with those that are a folder of commands. */
function skillsReached(
  listed: Split,
  input: LoadInput,
  isReadAsPlugin: boolean,
): Split {
  const deep = claudeCodeSkillDepth(listed, input);
  const more = skillsAsCommands(input, isReadAsPlugin);
  return {
    project: oncePerPath([...deep.project, ...more.project]),
    plugin: oncePerPath([...deep.plugin, ...more.plugin]),
    notLoaded: deep.notLoaded,
  };
}

const agentsReached = (listed: Split, input: LoadInput): Split => ({
  ...listed,
  project: [
    ...listed.project,
    ...dropIns(input)
      .flatMap((root) => filesOfPlugin(input, root, "agent"))
      .map(asEntry),
  ],
  notLoaded: [...listed.notLoaded, ...refusedInside(SURFACES[1], input)],
});

/** The commands of the root plugin, less those that are a skill or its material. */
function ofPlugin(
  { plugin }: Split,
  input: LoadInput,
  isReadAsPlugin: boolean,
): readonly SurfaceEntry[] {
  // Where no plugin loads, each file is one that does not, and is named so.
  if (!isReadAsPlugin || input.plugin("").kind === "refused") return plugin;
  const { files } = inCommands(
    plugin.map(({ path }) => path),
    listedByManifest(input, "", "command"),
  );
  return plugin.filter(({ path }) => files.includes(path));
}

/** The commands, less those that are a skill or its material. */
function commandsReached(
  listed: Split,
  input: LoadInput,
  isReadAsPlugin: boolean,
): Split {
  const own = inCommands(listed.project.map(({ path }) => path));
  // An owner may have the root's folders listed as the project's own.
  const skills = skillsAsCommands(input, isReadAsPlugin).plugin;
  const isOwn = new Set(
    [...own.folders, ...own.files].filter(
      (path) => !skills.some((skill) => skill.path === path),
    ),
  );
  const inside = dropIns(input).flatMap(
    (root) => commandsOf(input, root).files,
  );
  return {
    project: [
      ...listed.project.filter(({ path }) => isOwn.has(path)),
      ...inside.map(asEntry),
    ],
    plugin: ofPlugin(listed, input, isReadAsPlugin),
    notLoaded: [...listed.notLoaded, ...refusedInside(SURFACES[2], input)],
  };
}

/** `listed` with what the plugins inside bring, less what is no entry. */
export const REACHED: Readonly<
  Record<
    Surface["kind"],
    (listed: Split, input: LoadInput, isReadAsPlugin: boolean) => Split
  >
> = {
  skill: skillsReached,
  agent: agentsReached,
  command: commandsReached,
};
