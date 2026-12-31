/**
 * Which of the listed files a session of Cursor has (cursor-agent
 * 2026.12.23-045d656, held by `../loading-oracle.real-agent.test.ts`): a plugin's
 * folders only of an installed plugin, and its skills one folder deep where a
 * project's are looked for at any depth.
 */
import { posix } from "node:path";

import type { Load, LoadInput } from "../entries/harness/kit.js";
import {
  leavingOut,
  pluginFolders,
  ROOT_SKILL,
  type Listed,
} from "./prototype-load.test-support.js";

const PLUGIN_ONLY =
  "Cursor reads it only in a plugin: add .cursor-plugin/plugin.json, or move it below .cursor/";

/** The `SKILL.md` at a plugin's root is a skill, unless its manifest names folders. */
const isPluginSkill = (input: LoadInput, path: string): boolean => {
  const folders = pluginFolders(input, "skill");
  return path === ROOT_SKILL
    ? folders.join() === "skills"
    : folders.includes(posix.dirname(posix.dirname(path)));
};

const whyNot =
  (input: LoadInput) =>
  ({ surface, entry: { path }, session }: Listed): string | null => {
    if (surface !== "skill") return null;
    if (session === "plugin")
      return isPluginSkill(input, path)
        ? null
        : "Cursor looks for a plugin's skills one folder deep";
    return path === ROOT_SKILL
      ? "Cursor offers no SKILL.md at a repository's root: move it to .cursor/skills/<name>/"
      : null;
  };

export const cursorLoad: Load = (input) =>
  leavingOut(input, PLUGIN_ONLY, whyNot(input));
