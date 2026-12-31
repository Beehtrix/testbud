/**
 * What Codex makes of a `plugin.json` (0.180.0, held by
 * `./manifest-forms.real-agent.test.ts`). One it refuses is never installed, so the
 * plugin brings nothing. Of one it takes, it ignores a `skills` it cannot use and
 * reads the plugin's own `skills/`, and a `hooks` likewise.
 *
 * Only what was seen to be refused is refused here. What this passes and Codex
 * does not is a miss, and the test lists each one it knows.
 *
 * 🔴 NO `remeda` AND NO SCHEMA LIBRARY HERE: a compiled hook loads the layout
 * this is part of.
 */
import type { ManifestRead } from "../../entries/harness/kit.js";

/** Where a Codex plugin keeps its manifest. */
export const MANIFEST = ".codex-plugin/plugin.json";

export type Json = Readonly<Record<string, unknown>>;

export const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What is wrong with a value, as the end of a clause; `null` when nothing is. */
type Check = (value: unknown) => string | null;
type Checks = Readonly<Record<string, Check>>;

const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every(isText);

const unless =
  (isRight: (value: unknown) => boolean, why: string): Check =>
  (value) =>
    isRight(value) ? null : why;

const text = unless((v) => v === null || isText(v), "is not a string");
const texts = unless(isTexts, "is not a list of strings");

/** What is wrong with a word of letters, digits, `.`, `_`, `-` and what `also` is. */
function word(value: string, also = ""): string | null {
  const isRight = /^[\w.-]+$/.test(value.replaceAll(also, ""));
  if (isRight && value !== "..") return null;
  const marks = ["letters", "digits", ".", ...(also === "" ? [] : [also]), "_"];
  return `is ${JSON.stringify(value)}: only ${marks.join(", ")} and - may be in it`;
}

/** An empty name is as good as none: the marketplace has one. */
const name: Check = (value) => {
  if (!isText(value)) return "is not a string";
  return value === "" ? null : word(value);
};

const version: Check = (value) => {
  if (value === null) return null;
  if (!isText(value)) return "is not a string";
  // The spaces around it are no part of it.
  return word(value.trim(), "+");
};

/** What is wrong under the first key that has something wrong. */
function wrongUnder(checks: Checks, held: Json, at = ""): string | null {
  const wrong = Object.entries(checks).flatMap(([key, check]) => {
    const why = held[key] === undefined ? null : check(held[key]);
    return why === null ? [] : [`its "${at}${key}" ${why}`];
  });
  return wrong.at(0) ?? null;
}

/** What the plugin's page in Codex shows. */
const INTERFACE: Checks = {
  displayName: text,
  shortDescription: text,
  longDescription: text,
  developerName: text,
  category: text,
  websiteURL: text,
  websiteUrl: text,
  privacyPolicyURL: text,
  termsOfServiceURL: text,
  brandColor: text,
  composerIcon: text,
  logo: text,
  logoDark: text,
  capabilities: texts,
  screenshots: texts,
};

/** The keys a wrong value of refuses the plugin; any other key may hold anything. */
const CHECKS: Checks = {
  name,
  version,
  description: text,
  keywords: texts,
  apps: text,
  // A list is read by position, which nobody writes: not judged.
  interface: unless((v) => typeof v === "object", "is not an object"),
};

function wrongIn(manifest: Json): string | null {
  const page = manifest["interface"];
  return (
    wrongUnder(CHECKS, manifest) ??
    (isRecord(page) ? wrongUnder(INTERFACE, page, "interface.") : null)
  );
}

/** Whether Codex follows it: a folder below the plugin's own, spelled `./a/b`. */
const isFollowed = (path: string): boolean =>
  /^\.\/[^/]/.test(path) && !path.split("/").includes("..");

/** The folders `skills` names, as Codex takes them; none when it reads the plugin's own. */
function foldersOf(skills: unknown): readonly string[] {
  const named = isText(skills) ? [skills] : skills;
  return isTexts(named) ? named.filter(isFollowed) : [];
}

/** The block in what a file of hooks holds: `{ "hooks": { … } }` and a `description`. */
function blockIn(held: unknown): Json | null {
  if (!isRecord(held)) return null;
  const { hooks = {}, description, ...others } = held;
  const isOne =
    isRecord(hooks) &&
    (description == null || isText(description)) &&
    Object.keys(others).length === 0;
  return isOne ? hooks : null;
}

/**
 * What `hooks` registers, as Codex takes it: paths, or the blocks themselves;
 * none when it reads the plugin's own file. A block with no `hooks` key around
 * it is none, and a list of both kinds is not taken either.
 */
function hooksOf(hooks: unknown): readonly unknown[] {
  const listed: readonly unknown[] = Array.isArray(hooks) ? hooks : [hooks];
  if (isTexts(listed)) return listed.filter(isFollowed);
  const blocks = listed.map(blockIn);
  return blocks.includes(null) ? [] : blocks;
}

/** `manifest` without a `skills` or a `hooks` that Codex ignores. */
function asTaken({ skills, hooks, ...rest }: Json): Json {
  const folders = foldersOf(skills);
  const registered = hooksOf(hooks);
  return {
    ...rest,
    ...(folders.length === 0 ? {} : { skills: folders }),
    ...(registered.length === 0 ? {} : { hooks: registered }),
  };
}

/** The JSON of `written`; `undefined` when it is none. */
function jsonOf(written: string): unknown {
  try {
    return JSON.parse(written);
  } catch {
    return undefined;
  }
}

/** A `plugin.json` as Codex reads it, for `experimental_readManifest`. */
export function codexManifest(written: string): ManifestRead {
  const held = jsonOf(written);
  // A list is read by position, as `interface` is.
  const manifest = Array.isArray(held) ? {} : held;
  if (!isRecord(manifest))
    return { kind: "refused", why: "it is not a JSON object" };
  const why = wrongIn(manifest);
  return why === null
    ? { kind: "read", manifest: asTaken(manifest) }
    : { kind: "refused", why };
}
