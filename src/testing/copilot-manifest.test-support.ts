/**
 * What Copilot CLI makes of a plugin's `plugin.json` (1.0.129, held by
 * `./copilot-manifest.real-agent.test.ts`): it refuses one that is not JSON, and
 * one whose `skills` is of another shape or leads out of the plugin. Any other
 * key may hold anything.
 */
import { posix } from "node:path";

import type { ManifestRead } from "../entries/harness/kit.js";

/** The places it looks for a manifest, first found first. */
export const COPILOT_MANIFESTS = [
  ".plugin/plugin.json",
  "plugin.json",
  ".github/plugin/plugin.json",
  ".claude-plugin/plugin.json",
] as const;

type Json = Readonly<Record<string, unknown>>;
const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isTexts = (v: unknown): v is readonly string[] =>
  Array.isArray(v) && v.every((item) => typeof item === "string");

const refused = (why: string): ManifestRead => ({ kind: "refused", why });

/** Whether `skills` names nothing, and the plugin's own folder is read. */
const isUnsaid = (skills: unknown): boolean =>
  skills === undefined || skills === null || skills === "";

/** The folders `skills` names; `null` for a shape it refuses. */
function foldersOf(skills: unknown): readonly string[] | null {
  if (typeof skills === "string") return [skills];
  if (isTexts(skills)) return skills;
  // The one form that adds to the plugin's own folder.
  return isRecord(skills) && isTexts(skills["paths"])
    ? ["skills", ...skills["paths"]]
    : null;
}

const leadsOut = (path: string): boolean =>
  posix.isAbsolute(path) || posix.normalize(path).split("/")[0] === "..";

/** `c`, `./c` and `c/` are one folder to it; testbud follows a path that starts with `./`. */
const asWritten = (path: string): string => `./${posix.normalize(path)}`;

function readFields({ skills, ...rest }: Json): ManifestRead {
  if (isUnsaid(skills)) return { kind: "read", manifest: rest };
  const folders = foldersOf(skills);
  if (folders === null) return refused('its "skills" is not a list of folders');
  const out = folders.find(leadsOut);
  return out === undefined
    ? { kind: "read", manifest: { ...rest, skills: folders.map(asWritten) } }
    : refused(`its "skills" leads out of the plugin: ${out}`);
}

/** The JSON of `written`; `null` when it is none, as for a `null`, which is refused too. */
function jsonOf(written: string): unknown {
  try {
    return JSON.parse(written.replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

/** A `plugin.json` as Copilot reads it, for `experimental_readManifest`. */
export function copilotManifest(written: string): ManifestRead {
  const held = jsonOf(written);
  if (held === null) return refused("it is not JSON");
  return readFields(isRecord(held) ? held : {});
}
