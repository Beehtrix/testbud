/**
 * What Claude Code makes of a `SKILL.md` in a commands folder (2.1.358, held by
 * `./manifest-forms.real-agent.test.ts`).
 *
 * In a plugin the folder that holds it is one skill, called as the folder is,
 * and all else in the folder is that skill's material. In the project's own
 * `.claude/commands/` the folder is one command. A `SKILL.md` the manifest names
 * itself is a command like any other file.
 *
 * 🔴 NO `remeda` HERE: a compiled hook loads the layout this is part of.
 */
import { posix } from "node:path";

const SKILL_FILE = "SKILL.md";

/** The files of a commands folder, by what each is. */
interface InCommands {
  /** The `SKILL.md` of each folder that is an entry whole. */
  readonly folders: readonly string[];
  readonly files: readonly string[];
}

const isBelow = (path: string, dir: string): boolean =>
  path.startsWith(`${dir}/`);

/** `paths` of a commands folder; the manifest names those of `named` themselves. */
export function inCommands(
  paths: readonly string[],
  named: readonly string[] = [],
): InCommands {
  const dirs = paths
    .filter((p) => posix.basename(p) === SKILL_FILE && !named.includes(p))
    .map((p) => posix.dirname(p));
  const outer = dirs.filter((dir) => !dirs.some((o) => isBelow(dir, o)));
  return {
    folders: outer.map((dir) => `${dir}/${SKILL_FILE}`),
    files: paths.filter((p) => !outer.some((dir) => isBelow(p, dir))),
  };
}
