/**
 * Which skills, agents and commands each of two sessions has, held to the real
 * program: one in a repository, and one with that repository installed as a
 * plugin. When this fails, the reading is wrong or stale: fix
 * `./plugin-folders.ts`, not the case.
 *
 * WHAT IT DOES NOT COVER: a plugin copied into `.claude/skills/` and the depths a
 * skill loads at (`../../loading-oracle.real-agent.test.ts`), and a marketplace.
 */
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";

import { mapValues } from "remeda";
import { afterAll, describe, expect } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../../core/test-utils.js";
import type { LoadAnswer } from "../../core/load.js";
import { answerFor } from "../../found-surfaces.js";
import { diskView } from "../../host/disk-view.io.js";
import { loadForScan } from "../../plugin-loader.js";
import { loadedFiles } from "../../read-surfaces.js";
import { repoOf, withSeen } from "../../surface-repo.js";
import { testOnAgent } from "../../testing/binaries.test-support.js";
import { claudeCodeLayout } from "./layout.js";
import { claudeLoads } from "./loaded-session.test-support.js";
import { claudeCodeRuntime } from "./runtime.js";

const MANIFEST = ".claude-plugin/plugin.json";

const headed = (name: string): string =>
  `---\nname: ${name}\ndescription: Use when asked for ${name}.\n---\nDo it.\n`;
const manifest = (more: object) => ({
  [MANIFEST]: JSON.stringify({ name: "p", version: "1.0.0", ...more }),
});

/** One of each kind in the project's folders and in a plugin's. */
const BOTH = {
  ".claude/skills/own-skill/SKILL.md": headed("own-skill"),
  ".claude/agents/own-agent.md": headed("own-agent"),
  ".claude/commands/own-command.md": "Do it.\n",
  "skills/root-skill/SKILL.md": headed("root-skill"),
  "agents/root-agent.md": headed("root-agent"),
  "commands/root-command.md": "Do it.\n",
  "extra/listed-skill/SKILL.md": headed("listed-skill"),
};

/** The whole repository as one skill. */
const TOP = { "SKILL.md": headed("whole-repo") };
const OWN = {
  ".claude/skills/own-skill/SKILL.md": headed("own-skill"),
};

/** A plugin put into another folder, with one of each kind and two its manifest may list. */
const inside = (dir: string, more: object = {}) => ({
  [`${dir}/${MANIFEST}`]: JSON.stringify({
    name: "p",
    version: "1.0.0",
    ...more,
  }),
  [`${dir}/custom/named-agent.md`]: headed("named-agent"),
  [`${dir}/custom/named-command.md`]: "Do it.\n",
  [`${dir}/skills/in-skill/SKILL.md`]: headed("in-skill"),
  [`${dir}/agents/in-agent.md`]: headed("in-agent"),
  [`${dir}/commands/in-command.md`]: "Do it.\n",
});

/** A repository, and the files of it that no session has. */
interface Repository {
  /** Whether it is a plugin; a manifest of its own says so without this. */
  readonly isPlugin?: true;
  readonly files: Readonly<Record<string, string>>;
  /** A link's path to the folder it leads to. */
  readonly links?: Readonly<Record<string, string>>;
  readonly left: readonly string[];
}

/** A commands folder that is one skill, whole, and that skill's material. */
const DEEP = "skills/group/deep-skill/SKILL.md";
const COMMANDS_SKILL = {
  "commands/SKILL.md": headed("commands"),
  "commands/material.md": "Read it.\n",
};
/** What says that a repository is a plugin when it has no manifest of its own. */
const NO_MANIFEST = {
  "a marketplace": {
    ".claude-plugin/marketplace.json": JSON.stringify({
      name: "m",
      owner: { name: "o" },
      plugins: [{ name: "p", source: "./" }],
    }),
  },
  "the neutral manifest": {
    "plugin.json": JSON.stringify({
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      name: "p",
      version: "1.0.0",
      description: "A plugin.",
    }),
  },
};
const SHAPES: Readonly<Record<string, Repository>> = {
  "with one of each kind": { files: BOTH, left: [] },
  "with a SKILL.md at the root and a skills folder": {
    files: { ...BOTH, ...TOP },
    left: ["SKILL.md"],
  },
  "with a SKILL.md at the root and no skills folder": { files: TOP, left: [] },
  "whose commands folder is a skill": {
    files: { ...COMMANDS_SKILL, [DEEP]: headed("deep-skill") },
    left: [DEEP],
  },
  "with a skill among its commands": {
    files: {
      "commands/root-command.md": "Do it.\n",
      "commands/named-command/SKILL.md": headed("named-command"),
      "commands/named-command/material.md": "Read it.\n",
    },
    left: [],
  },
};

const REPOSITORIES: Readonly<Record<string, Repository>> = {
  "no plugin": {
    files: BOTH,
    left: [
      "skills/root-skill/SKILL.md",
      "agents/root-agent.md",
      "commands/root-command.md",
    ],
  },
  "a plugin": { files: { ...BOTH, ...manifest({}) }, left: [] },
  "a plugin whose manifest lists a skill": {
    files: { ...BOTH, ...manifest({ skills: ["./extra/listed-skill"] }) },
    left: [],
  },
  "a plugin whose manifest lists the project's skills": {
    files: { ...BOTH, ...manifest({ skills: ["./.claude/skills"] }) },
    left: [],
  },
  "no plugin, with a SKILL.md at the root": {
    files: { ...OWN, ...TOP },
    left: ["SKILL.md"],
  },
  "a plugin with a SKILL.md at the root and a skills folder": {
    files: { ...BOTH, ...TOP, ...manifest({}) },
    left: ["SKILL.md"],
  },
  "a plugin with a SKILL.md at the root and no skills folder": {
    files: { ...OWN, ...TOP, ...manifest({}) },
    left: [],
  },
  "a plugin whose manifest lists the root beside its skills folder": {
    files: { ...BOTH, ...TOP, ...manifest({ skills: ["./"] }) },
    left: [],
  },
  // Guards (P0): the one skill of a plugin, gone from every list.
  ...Object.fromEntries(
    Object.entries(NO_MANIFEST).flatMap(([by, says]) =>
      Object.entries(SHAPES).map(([shape, { files, left }]) => [
        `a plugin only ${by} names, ${shape}`,
        { files: { ...OWN, ...files, ...says }, left, isPlugin: true as const },
      ]),
    ),
  ),
  "no plugin, with a SKILL.md in a commands folder": {
    files: { ...OWN, ...COMMANDS_SKILL },
    left: Object.keys(COMMANDS_SKILL),
  },
  // Guards: an agent nobody has, graded in place of the one the manifest names.
  "a plugin in the project's skills whose manifest lists its files": {
    files: {
      ...OWN,
      ...inside(".claude/skills/p", {
        agents: ["./custom/named-agent.md"],
        commands: ["./custom/named-command.md"],
      }),
    },
    left: [],
  },
  "a plugin in the project's skills whose manifest names a command": {
    files: {
      ...OWN,
      ...inside(".claude/skills/p", {
        commands: { "named-command": { source: "./custom/named-command.md" } },
      }),
    },
    left: [],
  },
  "a plugin in the project's skills whose manifest lists no agent": {
    files: { ...OWN, ...inside(".claude/skills/p", { agents: [] }) },
    left: [],
  },
  // Guards (P0): what is behind a link, taken for what is not there.
  "a plugin linked into the project's skills": {
    files: { ...OWN, ...inside("vendor/p") },
    links: { ".claude/skills/p": "vendor/p" },
    left: [],
  },
  "a skills folder that is a link, with a plugin in it": {
    files: {
      "shared/own-skill/SKILL.md": headed("own-skill"),
      "shared/group/deep-skill/SKILL.md": headed("deep-skill"),
      ...inside("shared/p"),
    },
    links: { ".claude/skills": "shared" },
    left: [".claude/skills/group/deep-skill/SKILL.md"],
  },
};

/** The names the files above go by; any other is the agent's own. */
const NAMES = Object.values(REPOSITORIES)
  .flatMap(({ files }) => Object.keys(files))
  .filter((path) => path.endsWith(".md"))
  .map((path) => nameOf(path));

function nameOf(path: string): string {
  if (path === "SKILL.md") return "whole-repo";
  return basename(path) === "SKILL.md"
    ? basename(dirname(path))
    : basename(path, ".md");
}

const inOrder = (names: readonly string[]): readonly string[] =>
  [...names].sort((a, b) => a.localeCompare(b));

const tmp = makeTmpDir("surface-loading");
afterAll(() => {
  cleanupTmpDir(tmp);
});

function laid(name: string, { files, links = {} }: Repository) {
  const at = join(tmp, name.replaceAll(/\W/g, "-"));
  Object.entries(files).forEach(([path, text]) => {
    mkdirSync(dirname(join(at, "repo", path)), { recursive: true });
    writeFileSync(join(at, "repo", path), text);
  });
  Object.entries(links).forEach(([path, target]) => {
    const link = join(at, "repo", path);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(relative(dirname(link), join(at, "repo", target)), link);
  });
  mkdirSync(join(at, "empty"));
  return at;
}

/** What the agent has in one session. */
const hasIn = (at: string, as: "project" | "plugin") =>
  mapValues(
    claudeLoads.ask({
      home: join(at, `home-${as}`),
      ...(as === "project"
        ? { cwd: join(at, "repo") }
        : { cwd: join(at, "empty"), plugin: join(at, "repo") }),
    }),
    (loaded) =>
      loaded.kind === "lists"
        ? inOrder(
            loaded.names
              .map((name) => name.split(":").at(-1) ?? name)
              .filter((name) => NAMES.includes(name)),
          )
        : loaded.kind,
  );

const FIELDS = {
  skill: "skills",
  agent: "agents",
  command: "commands",
} as const;

/** The adapter's answer about the repository, kind by kind. */
function answersFor(at: string) {
  const layout = claudeCodeLayout;
  const view = diskView(join(at, "repo"));
  const { entries, seen } = loadForScan(view, layout);
  const listed = loadedFiles(entries, view.root);
  const asked = {
    view,
    layout,
    roots: [],
    dialect: {},
    repo: withSeen(repoOf({ view }), seen),
  };
  const answers = mapValues(
    listed,
    (files, kind): LoadAnswer => answerFor(kind, files, asked),
  );
  return {
    readFor: (as: "project" | "plugin") =>
      mapValues(FIELDS, (field, kind) =>
        inOrder((answers[kind][as]?.[field] ?? []).map((e) => nameOf(e.path))),
      ),
    left: Object.values(answers).flatMap((a) =>
      a.notLoaded.map((n) => n.entry.path),
    ),
  };
}

/** Three commands a manifest writes out, two of them of one file, beside a listed group. */
const WRITTEN: Repository = {
  files: {
    ...OWN,
    "shared.md": "Do it.\n",
    "skills/group/deep-skill/SKILL.md": headed("deep-skill"),
    ...manifest({
      commands: {
        first: { source: "./shared.md" },
        second: { source: "./shared.md" },
        said: { content: "Do it." },
      },
      skills: ["./skills/group"],
    }),
  },
  left: [],
};

describe("each session has what testbud says it has", () => {
  const it = testOnAgent(claudeCodeRuntime);
  it("the commands a manifest writes out", () => {
    const at = laid("written out", WRITTEN);
    const has = claudeLoads.ask({
      home: join(at, "home"),
      cwd: join(at, "empty"),
      plugin: join(at, "repo"),
    }).command;
    const names =
      has.kind === "lists" ? has.names.map((n) => n.split(":").at(-1)) : [];
    const { entries } = loadForScan(
      diskView(join(at, "repo")),
      claudeCodeLayout,
    );
    // Guards: a second name for one file, counted though no session offers it.
    expect(
      ["first", "second", "said"].filter((n) => names.includes(n)),
    ).toEqual(
      entries.filter((e) => e.surface === "command").map((e) => e.loadedAs),
    );
    // Guards (P0): the text of an inline command, taken for the manifest's own.
    expect(answersFor(at).readFor("plugin").skill).toEqual(["deep-skill"]);
    expect(hasIn(at, "plugin")).toMatchObject({ skill: ["deep-skill"] });
  });
  for (const [name, repository] of Object.entries(REPOSITORIES))
    it(name, () => {
      const at = laid(name, repository);
      const { readFor, left } = answersFor(at);
      // THE CONTROL: a session with nothing would agree with an empty reading.
      expect(readFor("project").skill).toContain("own-skill");
      expect(hasIn(at, "project")).toEqual(readFor("project"));
      if (repository.isPlugin ?? MANIFEST in repository.files) {
        // Guards (P0): a skill people installed, reported as one nobody has.
        expect(hasIn(at, "plugin")).toEqual(readFor("plugin"));
      } else {
        expect(readFor("plugin")).toEqual({
          skill: [],
          agent: [],
          command: [],
        });
      }
      expect(left).toEqual(repository.left);
    });
});
