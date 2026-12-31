/**
 * Which plugin manifests Claude Code refuses (2.1.358, held by
 * `./manifest-forms.real-agent.test.ts`). One bad value in a `plugin.json` and the
 * plugin brings nothing: no skill, agent, command, hook or MCP server.
 *
 * Only what was seen to be refused is refused here. The published schema of the
 * file is no guide: it refuses manifests that load, such as one whose `author`
 * is a word. What this passes and Claude Code does not is a miss, and the test
 * lists each one it knows.
 *
 * 🔴 NO SCHEMA LIBRARY HERE: a compiled hook loads the layout this is part of.
 */
import type { ManifestRead } from "../../entries/harness/kit.js";
import { isRecord } from "./skill-paths.js";

/** What is wrong with a value, as the end of a clause; `null` when nothing is. */
type Check = (value: unknown) => string | null;

const said = (value: unknown): string => JSON.stringify(value);

const first = (found: readonly (string | null)[]): string | null =>
  found.find((why) => why !== null) ?? null;

const isText = (value: unknown): value is string => typeof value === "string";

/** `why`, unless `isRight` holds. */
const unless =
  (isRight: (value: unknown) => boolean, why: string): Check =>
  (value) =>
    isRight(value) ? null : why;

const text = unless(isText, "is not a string");
const object = unless(isRecord, "is not an object");

/** A path in the plugin: it starts with `./`, and may lead out again. */
const path =
  (...endings: readonly string[]): Check =>
  (value) => {
    if (!isText(value)) return "is not a path";
    if (!value.startsWith("./"))
      return `names ${said(value)}, which does not start with ./`;
    return endings.length === 0 || endings.some((e) => value.endsWith(e))
      ? null
      : `names ${said(value)}, which does not end in ${endings.join(" or ")}`;
  };

/** One of `item`, or a list of them. */
const oneOrMore =
  (item: Check): Check =>
  (value) =>
    Array.isArray(value) ? first(value.map(item)) : item(value);

const listOf =
  (item: Check): Check =>
  (value) =>
    Array.isArray(value) ? first(value.map(item)) : "is not a list";

/** An object whose every value passes `item`. */
const each =
  (item: (value: Readonly<Record<string, unknown>>) => string | null): Check =>
  (value) =>
    isRecord(value)
      ? first(
          Object.entries(value).map(([name, held]) => {
            const why = isRecord(held) ? item(held) : "is not an object";
            return why === null ? null : `has ${said(name)}, which ${why}`;
          }),
        )
      : "is not an object";

/** `check` for an object, `other` for anything else. */
const objectOr =
  (check: Check, other: Check): Check =>
  (value) =>
    isRecord(value) ? check(value) : other(value);

const filled =
  (what: string): Check =>
  (value) =>
    isText(value) && value !== "" ? null : `has no ${what}`;

const skillPath: Check = (value) => (value === "." ? null : path()(value));

/** A command by name: the file it is in, or its text, and not both. */
const command = each(({ source, content }) => {
  if ((source === undefined) === (content === undefined))
    return "needs a source or a content, and not both";
  return source === undefined ? filled("content")(content) : path()(source);
});

const REMOTE: readonly unknown[] = ["http", "sse", "ws"];

const mcpServer = each(({ type, command: run, url }) => {
  if (type === undefined || type === "stdio") return filled("command")(run);
  return REMOTE.includes(type) && !isText(url) ? "has no url" : null;
});

/** An address (a bundle to download) is not judged. */
const mcpPath: Check = (value) =>
  isText(value) && value.includes("://")
    ? null
    : path(".json", ".mcpb", ".dxt")(value);

const lspServer = each(({ command: run }) => filled("command")(run));

const option = each(({ type, title, description }) =>
  [type, title, description].every(isText)
    ? null
    : "needs a type, a title and a description",
);

const name: Check = (value) => {
  if (value === undefined) return "is not there";
  if (!isText(value) || value === "") return "is not a word";
  return /[\s/:@\\]/.test(value)
    ? `is ${said(value)}: a space, /, \\, : or @ may not be in it`
    : null;
};

/** The keys a wrong value of refuses the plugin; any other key may hold anything. */
const CHECKS: Readonly<Record<string, Check>> = {
  version: text,
  skills: oneOrMore(skillPath),
  agents: oneOrMore(path(".md")),
  commands: objectOr(command, oneOrMore(path())),
  hooks: oneOrMore(objectOr(object, path(".json"))),
  mcpServers: oneOrMore(objectOr(mcpServer, mcpPath)),
  lspServers: oneOrMore(objectOr(lspServer, path(".json"))),
  monitors: (value) =>
    Array.isArray(value) ? listOf(object)(value) : path(".json")(value),
  channels: listOf(object),
  outputStyles: oneOrMore(path()),
  themes: oneOrMore(path()),
  dependencies: unless(Array.isArray, "is not a list"),
  settings: object,
  userConfig: option,
};

/** What is wrong with a manifest, or `null`. */
function wrongIn(manifest: Readonly<Record<string, unknown>>): string | null {
  const checked = Object.entries({ name, ...CHECKS })
    .filter(([key]) => key === "name" || manifest[key] !== undefined)
    .map(([key, check]) => {
      const why = check(manifest[key]);
      return why === null ? null : `its "${key}" ${why}`;
    });
  return first(checked);
}

/** The JSON of `written`; `undefined` when it is none. A mark some editors put first is skipped. */
function jsonOf(written: string): unknown {
  try {
    return JSON.parse(written.replace(/^\uFEFF/, ""));
  } catch {
    return undefined;
  }
}

/** A `plugin.json` as Claude Code reads it, for `experimental_readManifest`. */
export function claudeCodeManifest(written: string): ManifestRead {
  const manifest = jsonOf(written);
  if (!isRecord(manifest))
    return { kind: "refused", why: "it is not a JSON object" };
  const why = wrongIn(manifest);
  return why === null ? { kind: "read", manifest } : { kind: "refused", why };
}
