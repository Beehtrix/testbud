/**
 * What the two prototype agents' `experimental_load` share: `listed`, with each
 * file the agent leaves out moved to `notLoaded`. Written from the public kit
 * alone, as the prototypes are.
 *
 * NOT COVERED: a plugin folder that is a link to the project's own, which
 * `src/adapters/codex/skills.ts` counts as the project's. TODO(#1717).
 */
import { posix } from "node:path";

import type {
  LoadAnswer,
  LoadInput,
  NotLoadedFile,
  SessionLoad,
  SurfaceEntry,
} from "../entries/harness/kit.js";

const KEYS = { skill: "skills", agent: "agents", command: "commands" } as const;
const SURFACES = ["skill", "agent", "command"] as const;
type Surface = (typeof SURFACES)[number];

/** One listed file, and the session it is listed for. */
export interface Listed {
  readonly surface: Surface;
  readonly entry: SurfaceEntry;
  readonly session: "project" | "plugin";
}

export const ROOT_SKILL = "SKILL.md";

/** The skill, agent and command files of both sessions. */
export const listedFiles = ({ listed }: LoadInput): readonly Listed[] =>
  (["project", "plugin"] as const).flatMap((session) =>
    SURFACES.flatMap((surface) =>
      (listed[session]?.[KEYS[surface]] ?? []).map((entry) => ({
        surface,
        entry,
        session,
      })),
    ),
  );

/** The folders a plugin's files of one kind are looked for in. */
export function pluginFolders(
  input: LoadInput,
  surface: Surface,
): readonly string[] {
  const at = input.plugin("");
  const named = at.kind === "plugin" ? at.named[surface] : [];
  const own = (input.layout.surfaces[surface] ?? [])
    .filter(({ scope }) => scope === "plugin")
    .map(({ dir }) => dir);
  return named.length > 0 ? named.map((p) => posix.join(p, ".")) : own;
}

const isPlugin = (input: LoadInput): boolean =>
  input.pluginBy !== undefined || input.plugin("").kind !== "none";

const without = (
  session: SessionLoad,
  left: readonly SurfaceEntry[],
): SessionLoad => {
  const kept = (entries: readonly SurfaceEntry[]) =>
    entries.filter((e) => !left.includes(e));
  return {
    ...session,
    skills: kept(session.skills),
    agents: kept(session.agents),
    commands: kept(session.commands),
  };
};

/**
 * `listed`, less each file `whyNot` has a reason for. A folder of a plugin is
 * read nowhere else, so `needsPlugin` is why all of it is left in a repository
 * that is none. One whose only skill is the `SKILL.md` at its root is a skill's
 * own folder, there to be copied, and is left as it is.
 */
export function leavingOut(
  input: LoadInput,
  needsPlugin: string,
  whyNot: (file: Listed) => string | null,
): LoadAnswer {
  const { listed } = input;
  const files = listedFiles(input);
  const isInstalled = isPlugin(input);
  if (!isInstalled && files.every(({ entry }) => entry.path === ROOT_SKILL))
    return listed;
  const notLoaded = files.flatMap((file): readonly NotLoadedFile[] => {
    const { surface, entry, session } = file;
    const isAtRoot = entry.path === ROOT_SKILL;
    const why =
      session === "plugin" && !isInstalled && !isAtRoot
        ? needsPlugin
        : whyNot(file);
    return why === null ? [] : [{ surface, entry, why }];
  });
  const left = notLoaded.map(({ entry }) => entry);
  return {
    project: without(listed.project, left),
    ...(isInstalled &&
      listed.plugin && { plugin: without(listed.plugin, left) }),
    notLoaded: [...listed.notLoaded, ...notLoaded],
  };
}
