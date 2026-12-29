/**
 * What loads out of the manifest folder, held to the real `claude` (2.1.187 and
 * 2.1.358). By itself nothing in `.claude-plugin/` does, `plugin.json` aside; a
 * marketplace that names the folder as a plugin, and a manifest or a marketplace
 * entry that names a file or a folder in it, each make it load. So a folder in
 * there loses something only when no session loads what it holds.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { mapValues } from "remeda";
import { afterAll, describe, expect } from "vitest";

import { strandedFolders } from "../../core/stranded-folders.js";
import { cleanupTmpDir, makeTmpDir } from "../../core/test-utils.js";
import { testWithBinary } from "../../testing/binaries.test-support.js";
import { layDown } from "../../testing/mcp-repositories.test-support.js";
import { claudeCodeLayout } from "./layout.js";
import { claudeCodeRuntime } from "./runtime.js";
import { runSession } from "./scripted-session.test-support.js";

type Files = Readonly<Record<string, string>>;

const tmp = makeTmpDir("claude-manifest-folder");
afterAll(() => {
  cleanupTmpDir(tmp);
});

const DIR = ".claude-plugin";
const SKILL = `${DIR}/skills/dig/SKILL.md`;
const AGENT = `${DIR}/agents/digger.md`;
const COMMAND = `${DIR}/commands/look.md`;
const HOOKS = `${DIR}/hooks/hooks.json`;
const SCRIPT = `${DIR}/hooks/run.sh`;

const text = (name: string): string =>
  `---\nname: ${name}\ndescription: Use ${name}\n---\nBody\n`;
/** A command that writes `mark` into the log beside the repository. */
const writes = (log: string, mark: string): string =>
  `echo ${mark} >> '${log}'`;
const registers = (command: string): string =>
  JSON.stringify({
    hooks: { SessionStart: [{ hooks: [{ type: "command", command }] }] },
  });

/** One of each kind, all in the manifest folder. */
const inside = (log: string): Files => ({
  [SKILL]: text("dig"),
  [AGENT]: text("digger"),
  [COMMAND]: "---\ndescription: Look\n---\nBody\n",
  [HOOKS]: registers(writes(log, HOOKS)),
});
const manifest = (more: object = {}): Files => ({
  [`${DIR}/plugin.json`]: JSON.stringify({
    name: "mine",
    version: "1.0.0",
    description: "d",
    ...more,
  }),
});
const listing = (entry: object): Files => ({
  [`${DIR}/marketplace.json`]: JSON.stringify({
    name: "m",
    owner: { name: "o" },
    plugins: [{ name: "mine", description: "d", ...entry }],
  }),
});

interface Shape {
  readonly files: (log: string) => Files;
  /** Installed out of its own marketplace; otherwise loaded from the root. */
  readonly installed?: true;
  /** The files of the manifest folder a session has. */
  readonly loads: readonly string[];
  /** The folder is itself a plugin's root. */
  readonly isPlugin?: true;
  /** The folders in it that lose something. */
  readonly stranded: readonly string[];
}

const ALL = ["skills", "agents", "commands", "hooks"];
const EVERYTHING = [AGENT, COMMAND, HOOKS, SKILL];

const SHAPES: Readonly<Record<string, Shape>> = {
  "nothing names it": {
    files: (log) => ({ ...inside(log), ...manifest() }),
    loads: [],
    stranded: ALL,
  },
  "a marketplace names the repository's root": {
    files: (log) => ({
      ...inside(log),
      ...manifest(),
      ...listing({ source: "./" }),
    }),
    installed: true,
    loads: [],
    stranded: ALL,
  },
  "a marketplace names the folder as a plugin": {
    files: (log) => ({
      ...inside(log),
      ...manifest(),
      ...listing({ source: "./.claude-plugin" }),
    }),
    installed: true,
    isPlugin: true,
    loads: EVERYTHING,
    stranded: [],
  },
  "the manifest names all of it": {
    files: (log) => ({
      ...inside(log),
      ...manifest({
        skills: "./.claude-plugin/skills/",
        commands: "./.claude-plugin/commands/",
        agents: [`./${AGENT}`],
        hooks: `./${HOOKS}`,
      }),
    }),
    loads: EVERYTHING,
    stranded: [],
  },
  "the manifest names one skill": {
    files: (log) => ({
      ...inside(log),
      ...manifest({ skills: ["./.claude-plugin/skills/dig"] }),
    }),
    loads: [SKILL],
    stranded: ["agents", "commands", "hooks"],
  },
  // Agents and hooks are named by file alone.
  "the manifest names its hooks folder": {
    files: (log) => ({
      ...inside(log),
      ...manifest({ hooks: "./.claude-plugin/hooks/" }),
    }),
    loads: [],
    stranded: ALL,
  },
  "the manifest names a path without ./": {
    files: (log) => ({
      ...inside(log),
      ...manifest({ commands: ".claude-plugin/commands" }),
    }),
    loads: [],
    stranded: ALL,
  },
  "a marketplace entry names the files": {
    files: (log) => ({
      ...inside(log),
      ...manifest(),
      ...listing({
        source: "./",
        skills: ["./.claude-plugin/skills/dig"],
        commands: ["./.claude-plugin/commands/"],
        agents: [`./${AGENT}`],
      }),
    }),
    installed: true,
    loads: [AGENT, COMMAND, SKILL],
    stranded: ["hooks"],
  },
  "a marketplace entry lists the whole folder as skills": {
    files: (log) => ({
      ...inside(log),
      ...manifest(),
      ...listing({ source: "./", skills: ["./.claude-plugin"] }),
    }),
    installed: true,
    loads: [],
    stranded: ALL,
  },
  "a marketplace entry lists the skills folder": {
    files: (log) => ({
      ...inside(log),
      ...manifest(),
      ...listing({ source: "./", skills: ["./.claude-plugin/skills"] }),
    }),
    installed: true,
    loads: [SKILL],
    stranded: ["agents", "commands", "hooks"],
  },
  // The agent's file and the skill's are commands then.
  "a marketplace entry lists the whole folder as commands": {
    files: (log) => ({
      ...inside(log),
      ...manifest(),
      ...listing({ source: "./", commands: ["./.claude-plugin"] }),
    }),
    installed: true,
    loads: [AGENT, COMMAND, SKILL],
    stranded: ["hooks"],
  },
  "a root hook runs a script in it": {
    files: (log) => ({
      ...manifest(),
      "hooks/hooks.json": registers(`sh "\${CLAUDE_PLUGIN_ROOT}/${SCRIPT}"`),
      [SCRIPT]: writes(log, SCRIPT),
    }),
    loads: [SCRIPT],
    stranded: [],
  },
  "it holds notes": {
    files: () => ({ ...manifest(), [`${DIR}/commands/README.txt`]: "Notes\n" }),
    loads: [],
    stranded: [],
  },
};

/** The files of the manifest folder one session has, by the names it gives them. */
async function loadedIn(
  name: string,
  shape: Shape,
): Promise<readonly string[]> {
  const at = join(tmp, name.replaceAll(/\W+/g, "-"));
  const repo = join(at, "repo");
  const log = join(at, "log");
  layDown(at, { log: "" });
  layDown(repo, shape.files(log));
  const session = await runSession({
    at,
    cwd: join(at, "empty"),
    ...(shape.installed === true
      ? { installed: { market: repo, id: "mine@m" } }
      : { plugins: [repo] }),
  });
  const ends = (names: readonly string[], end: string) =>
    names.some((n) => n.endsWith(`:${end}`));
  const ran = readFileSync(log, "utf8").split("\n");
  return [
    ...(ends([...session.agents, ...session.commands], "digger")
      ? [AGENT]
      : []),
    ...(ends(session.commands, "look") ? [COMMAND] : []),
    ...[HOOKS, SCRIPT].filter((file) => ran.includes(file)),
    ...(ends(session.skills, "dig") ? [SKILL] : []),
  ];
}

describe("the manifest folder", () => {
  const it = testWithBinary(claudeCodeRuntime.agentBinary);
  mapValues(SHAPES, (shape, name) => {
    it(
      name,
      async () => {
        const loaded = await loadedIn(name, shape);
        expect(loaded).toEqual(shape.loads);
        // Guards: a folder charged as unloaded while a session has what is in it.
        expect(
          strandedFolders(claudeCodeLayout, {
            dir: DIR,
            files: Object.keys(shape.files("")),
            loaded,
            pluginRoots: shape.isPlugin === true ? [DIR] : [],
          }),
        ).toEqual(shape.stranded);
      },
      60_000,
    );
  });
});
