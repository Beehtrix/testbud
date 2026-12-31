/**
 * Which of the listed files a session of Copilot CLI has (1.0.129, held by
 * `../loading-oracle.real-agent.test.ts`): a plugin's folders only of an installed
 * plugin, no skill inside another skill's folder, and a plugin's agents and any
 * command straight in their folder.
 */
import { posix } from "node:path";

import type { Load, LoadInput } from "../entries/harness/kit.js";
import {
  leavingOut,
  listedFiles,
  pluginFolders,
  ROOT_SKILL,
  type Listed,
} from "./prototype-load.test-support.js";

const PLUGIN_ONLY =
  "Copilot reads it only in a plugin: add plugin.json, or move it below .github/";

/** Whether the root itself is a folder of the plugin's skills. */
const isRootNamed = (input: LoadInput): boolean =>
  pluginFolders(input, "skill").includes(".");

/** The skill whose folder holds the one at `path`, if one does. */
const skillAround = (
  input: LoadInput,
  { entry: { path }, session }: Listed,
): string | undefined =>
  listedFiles(input)
    .filter((f) => f.surface === "skill" && f.session === session)
    .map((f) => f.entry.path)
    .filter((other) => other !== path)
    .find((other) =>
      other === ROOT_SKILL
        ? isRootNamed(input)
        : path.startsWith(`${posix.dirname(other)}/`),
    );

function whyNoSkill(input: LoadInput, file: Listed): string | null {
  if (file.entry.path === ROOT_SKILL)
    return isRootNamed(input)
      ? null
      : "Copilot offers no SKILL.md at the root: move it to .github/skills/<name>/";
  const around = skillAround(input, file);
  return around === undefined
    ? null
    : `Copilot reads no skill inside another: ${around} is the one it takes`;
}

const isStraightIn = (folders: readonly string[], path: string): boolean =>
  folders.includes(posix.dirname(path));

const whyNot =
  (input: LoadInput) =>
  (file: Listed): string | null => {
    const { surface, session, entry } = file;
    if (surface === "skill") return whyNoSkill(input, file);
    if (surface === "agent" && session === "project") return null;
    const folders =
      session === "plugin"
        ? pluginFolders(input, surface)
        : (input.layout.surfaces[surface] ?? []).map(({ dir }) => dir);
    return isStraightIn(folders, entry.path)
      ? null
      : `Copilot reads no ${surface} in a folder below its own`;
  };

export const copilotLoad: Load = (input) =>
  leavingOut(input, PLUGIN_ONLY, whyNot(input));
