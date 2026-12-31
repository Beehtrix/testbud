/**
 * Which of the listed skills a session of Codex has (0.180.0, held by
 * `../../loading-oracle.real-agent.test.ts`). It reads a `skills/` at the root only
 * of an installed plugin, and offers no `SKILL.md` at the root itself.
 *
 * Codex installs any folder a marketplace lists, one with no manifest too. That
 * list is usually in another repository, so here a repository is a plugin when it
 * has a manifest of Codex's own.
 *
 * 🔴 NO `remeda` HERE: a compiled hook loads the layout this is part of.
 */
import { posix } from "node:path";

import type {
  LoadAnswer,
  LoadInput,
  NotLoadedFile,
  SurfaceEntry,
} from "../../entries/harness/kit.js";
import { MANIFEST } from "./manifest.js";

const ROOT_SKILL = "SKILL.md";

const isAtRoot = ({ path }: SurfaceEntry): boolean => path === ROOT_SKILL;

const left = (entry: SurfaceEntry, why: string): NotLoadedFile => ({
  surface: "skill",
  entry,
  why,
});

/**
 * Whether it is a file of a project folder under its other name: a link the
 * lister followed and counted once. A copy is listed at both paths.
 */
function isProjects(
  { layout, repo, listed }: LoadInput,
  path: string,
): boolean {
  const isListed = (own: string): boolean =>
    listed.project.skills.some((e) => e.path === own);
  const folders = layout.surfaces.skill ?? [];
  const within = folders
    .filter(({ scope }) => scope === "plugin")
    .map(({ dir }) => posix.relative(dir, path));
  return folders
    .filter(({ scope }) => scope === "project")
    .some(({ dir }) =>
      within
        .map((rel) => posix.join(dir, rel))
        .some((own) => !isListed(own) && repo.read(own) !== null),
    );
}

/** The skills with a folder of their own, by session, in a repository that is no plugin. */
function inNoPlugin(input: LoadInput): LoadAnswer {
  const { listed } = input;
  const inFolders = (listed.plugin?.skills ?? []).filter((e) => !isAtRoot(e));
  const own = inFolders.filter(({ path }) => isProjects(input, path));
  const others = inFolders.filter((e) => !own.includes(e));
  return {
    project: {
      ...listed.project,
      skills: [...listed.project.skills.filter((e) => !isAtRoot(e)), ...own],
    },
    notLoaded: [
      ...listed.notLoaded,
      ...others.map((entry) =>
        left(
          entry,
          `Codex reads ${posix.dirname(posix.dirname(entry.path))}/ only in a plugin: add ${MANIFEST}, or move the skill to .agents/skills/<name>/`,
        ),
      ),
    ],
  };
}

const inPlugin = ({ listed }: LoadInput): LoadAnswer => {
  const without = <T extends { readonly skills: readonly SurfaceEntry[] }>(
    session: T,
  ): T => ({ ...session, skills: session.skills.filter((e) => !isAtRoot(e)) });
  return {
    project: without(listed.project),
    ...(listed.plugin && { plugin: without(listed.plugin) }),
    notLoaded: listed.notLoaded,
  };
};

/**
 * The listed skills as Codex has them. The `SKILL.md` at the root stands for a
 * folder that is one skill, so it stays where there is no other and no plugin.
 */
export function codexSkills(input: LoadInput): LoadAnswer {
  const { listed, repo } = input;
  const all = [...listed.project.skills, ...(listed.plugin?.skills ?? [])];
  const root = all.find(isAtRoot);
  const isPlugin = repo.read(MANIFEST) !== null;
  if (root !== undefined && all.every(isAtRoot) && !isPlugin) return listed;
  const answer = isPlugin ? inPlugin(input) : inNoPlugin(input);
  if (root === undefined) return answer;
  const why = `Codex offers no ${ROOT_SKILL} at a repository's root: move it to .agents/skills/<name>/`;
  return { ...answer, notLoaded: [...answer.notLoaded, left(root, why)] };
}
