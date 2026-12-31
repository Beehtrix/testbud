/**
 * What a `plugin.json` may say, and what each way of saying it loads, held to
 * the real `claude`. The forms are laid out by table, not picked by hand: every
 * value under every key, so a form nobody thought of is still asked about.
 *
 *     FORMS     lists of skills, agents and commands, read by both sessions that
 *               can have a plugin: one in a project's `.claude/skills/`, and one
 *               it is installed for
 *     VERDICTS  any value under any key: is the plugin taken, or refused whole?
 *
 * WHEN IT FAILS, the reading is wrong or stale: fix `./manifest.ts` or
 * `./plugin-folders.ts`. A list of known differences here is part of the
 * expectation, so one that is no longer true fails too. There is none for a
 * manifest that loads and is called refused: that takes a grade from a plugin
 * people have, so it is never a known difference.
 *
 * WHAT IT DOES NOT COVER: `claude plugin install` (it answered as `--plugin-dir`
 * did for 37 of these manifests, 2.1.358, 2026-12-31).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import {
  chunk,
  difference,
  entries,
  isDeepEqual,
  keys,
  mapValues,
  sortBy,
  unique,
} from "remeda";
import { afterAll, describe, expect } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../../core/test-utils.js";
import { answerFor } from "../../found-surfaces.js";
import { diskView } from "../../host/disk-view.io.js";
import { loadForScan } from "../../plugin-loader.js";
import { loadedFiles } from "../../read-surfaces.js";
import { repoOf, withSeen } from "../../surface-repo.js";
import { testWithBinary } from "../../testing/binaries.test-support.js";
import { claudeCodeLayout } from "./layout.js";
import { listedWith } from "./loaded-session.test-support.js";
import { claudeCodeManifest } from "./manifest.js";
import { claudeCodeRuntime } from "./runtime.js";

const MANIFEST = ".claude-plugin/plugin.json";

// The program reports real paths, and a Mac's temp folder is a link.
const tmp = realpathSync(makeTmpDir("claude-manifest-forms"));
afterAll(() => {
  cleanupTmpDir(tmp);
});

const headed = (name: string): string =>
  `---\nname: ${name}\ndescription: Use when asked for ${name}.\n---\nDo it.\n`;

function write(root: string, files: Readonly<Record<string, string>>): void {
  for (const [path, text] of entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** An empty folder to run in, and a home for it. */
const nowhere = (name: string) => {
  const cwd = join(tmp, name, "empty");
  mkdirSync(cwd, { recursive: true });
  return { cwd, home: join(tmp, name, "home") };
};

const it = testWithBinary(claudeCodeRuntime.agentBinary);

// ── FORMS ──────────────────────────────────────────────────────────────────

const KINDS = ["skill", "agent", "command"] as const;
const FIELDS = {
  skill: "skills",
  agent: "agents",
  command: "commands",
} as const;

/** What a list may be, over the files of {@link pluginOf}. */
const FORMS: Readonly<Record<string, unknown>> = {
  "a file": "./c/x.md",
  "a folder": "./c",
  "a folder with a slash": "./c/",
  "a list of a file": ["./c/x.md"],
  "a list of a folder": ["./c"],
  "a file and a folder": ["./c/x.md", "./d"],
  "an empty list": [],
  "a missing file": ["./no.md"],
  "a missing folder": ["./no"],
  "a path without ./": ["c/x.md"],
  "a path that starts outside": ["../out.md"],
  "a good path and one outside": ["./c/x.md", "../out.md"],
  "a path that leads out": ["./c/../../out.md"],
  "the root": ["./"],
  "a dot": ".",
  "a named file": { called: { source: "./c/x.md" } },
  "a named text": { called: { content: "Do it." } },
  "a named folder": { called: { source: "./d" } },
  "a number": 3,
  null: null,
  "a list of a number": [3],
  "a skill's folder": ["./s/k"],
  "a folder of skills": ["./s"],
  "a skill's file": ["./s/k/SKILL.md"],
  "its own folders": ["./agents", "./commands", "./skills"],
  "a text file": ["./c/n.txt"],
};

const PLUGINS = KINDS.flatMap((kind) =>
  keys(FORMS).map((form) => ({ kind, form })),
).map((row, i) => ({ ...row, id: `p${i}` }));

/** One of each kind in the plugin's own folders, and files its manifest may name. */
const pluginOf = ({ id, kind, form }: (typeof PLUGINS)[number]) => ({
  [MANIFEST]: JSON.stringify({ name: id, [FIELDS[kind]]: FORMS[form] }),
  "agents/own-agent.md": headed("own-agent"),
  "commands/own-command.md": "Do it.\n",
  "skills/own-skill/SKILL.md": headed("own-skill"),
  "c/x.md": headed("x"),
  "c/n.txt": "Do it.\n",
  "d/y.md": headed("y"),
  "s/k/SKILL.md": headed("k"),
});

type Surfaces = Readonly<Record<(typeof KINDS)[number], readonly string[]>>;

const inOrder = (names: readonly string[]): readonly string[] =>
  sortBy(unique(names), (name) => name);

/** What the program lists of the plugin called `id`. */
const listedOf = (all: Surfaces, id: string): Surfaces =>
  mapValues(all, (names) =>
    inOrder(
      names
        .filter((name) => name.startsWith(`${id}:`))
        .map((name) => name.slice(name.lastIndexOf(":") + 1)),
    ),
  );

const nameOf = (path: string): string =>
  basename(path) === "SKILL.md"
    ? basename(dirname(path))
    : basename(path, ".md");

/** The files testbud says a session of the repository at `root` has. */
function readAt(root: string, as: "project" | "plugin"): Surfaces {
  const view = diskView(root);
  const { entries: found, seen } = loadForScan(view, claudeCodeLayout);
  const listed = loadedFiles(found, view.root);
  const asked = {
    view,
    layout: claudeCodeLayout,
    roots: [],
    dialect: {},
    repo: withSeen(repoOf({ view }), seen),
  };
  return mapValues(FIELDS, (field, kind) =>
    (answerFor(kind, listed[kind], asked)[as]?.[field] ?? []).map(
      ({ path }) => path,
    ),
  );
}

const within = (paths: Surfaces, dir: string): Surfaces =>
  mapValues(paths, (ps) =>
    inOrder(ps.filter((p) => p.startsWith(dir)).map(nameOf)),
  );

/**
 * Where the names differ, and why that is kept. testbud says which FILE is read;
 * these three are about what a command is called, or have no file.
 */
const NAMED_ELSE = {
  "command: a named file": "the manifest names it; the file is the one read",
  "command: a named text": "the manifest holds the text, so there is no file",
  "command: a skill's file": "a SKILL.md listed itself is a command `SKILL`",
};

/** The forms the two sides do not agree on. */
const differing = (
  has: (id: string) => Surfaces,
  says: (id: string) => Surfaces,
): readonly string[] =>
  PLUGINS.filter(({ id }) => !isDeepEqual(has(id), says(id))).map(
    ({ kind, form }) => `${kind}: ${form}`,
  );

describe("each form of a list", () => {
  it("in a project's skills folder", () => {
    const cwd = join(tmp, "project", "repo");
    for (const p of PLUGINS)
      write(join(cwd, ".claude/skills", p.id), pluginOf(p));
    execFileSync("git", ["init", "--quiet", cwd]);
    const all = listedWith({ cwd, home: join(tmp, "project", "home") });
    const read = readAt(cwd, "project");
    // THE CONTROL: a session with nothing would agree with an empty reading.
    expect(listedOf(all, "p0").skill).toContain("own-skill");
    // Guards (P0, #1735): a grade for what nobody has, or none for what they do.
    expect(
      differing(
        (id) => listedOf(all, id),
        (id) => within(read, `.claude/skills/${id}/`),
      ),
    ).toEqual(keys(NAMED_ELSE));
  }, 60_000);

  it("in an installed plugin", () => {
    const at = join(tmp, "installed", "plugins");
    for (const p of PLUGINS) write(join(at, p.id), pluginOf(p));
    const all = listedWith(
      nowhere("installed"),
      PLUGINS.map(({ id }) => join(at, id)),
    );
    expect(listedOf(all, "p0").skill).toContain("own-skill");
    // Guards (P0, #1735): as above, for the people who installed it.
    expect(
      differing(
        (id) => listedOf(all, id),
        (id) => within(readAt(join(at, id), "plugin"), ""),
      ),
    ).toEqual(keys(NAMED_ELSE));
  }, 60_000);
});

// ── VERDICTS ───────────────────────────────────────────────────────────────

/** Every key a manifest may have, those that take anything included. */
const KEYS = [
  ...["name", "version", "description", "author", "homepage", "repository"],
  ...["license", "keywords", "dependencies", "hooks", "commands", "agents"],
  ...["skills", "outputStyles", "themes", "channels", "mcpServers"],
  ...["lspServers", "monitors", "settings", "userConfig", "$schema"],
  ...["displayName", "strict"],
];

const VALUES: readonly unknown[] = [
  ...[3, null, true, "", "word", "./x", "../x", "./x.md", "./x.json", "."],
  ...[[], ["word"], ["./x"], [3], [null], [""], {}],
  ...[{ a: 3 }, { a: "x" }, { a: {} }, { name: "x" }],
];

const server = (a: object) => ({ mcpServers: { a } });
const command = (a: object) => ({ commands: { a } });
const lsp = (a: object) => ({ lspServers: { a } });
const option = (a: object) => ({ userConfig: { a } });
const asked = { type: "string", title: "t", description: "d" };

/** Manifests whose fault is deeper than one plain value. */
const DEEPER: readonly object[] = [
  ...[
    "a b",
    "a/b",
    "a:b",
    "a@b",
    "a\\b",
    "a\nb",
    "a\u00a0b",
    "é",
    "-a",
    "A.b_c",
    "..",
  ].map((name) => ({ name })),
  { agents: "./c/x.MD" },
  { agents: ["./c/x.md", "./c/x"] },
  { agents: "./c/x.md/" },
  { skills: ["."] },
  { skills: "./ " },
  { skills: [["./x"]] },
  command({ source: "c/x.md" }),
  command({ source: "./c/x.md" }),
  command({ source: "./c/x.md", content: "t" }),
  command({ content: "t" }),
  command({ content: "" }),
  command({ content: "t", more: 3 }),
  { hooks: { Stop: 3 } },
  { hooks: ["./h.json", { Stop: [] }] },
  { hooks: "./h.JSON" },
  server({ command: "x" }),
  server({ command: "" }),
  server({ url: "https://x" }),
  server({ type: "http", url: "https://x" }),
  server({ type: "http" }),
  server({ type: "sdk", name: "x" }),
  { mcpServers: "https://x.y/a.mcpb" },
  { mcpServers: ["./m.json", { a: { command: "x" } }] },
  lsp({ command: "x", extensionToLanguage: { ".x": "x" } }),
  option(asked),
  option({ type: "string" }),
  { channels: [{ server: "a" }] },
  { monitors: [{ name: "a", command: "x", description: "d" }] },
  { dependencies: ["gone@market"] },
];

/** Refused by the program and not said by testbud: TODO(#1738). */
const UNSAID: readonly object[] = [
  // It may be refused for a plugin that is not installed here.
  ...[["word"], ["./x"], [3], [null], [""], ["gone@market"]].map(
    (dependencies) => ({ dependencies }),
  ),
  // The inside of one entry, which testbud does not check key by key.
  command({ content: "t", description: 3 }),
  server({ type: "other" }),
  server({ command: "x", args: "y" }),
  server({ command: "x", env: { A: 3 } }),
  { mcpServers: "https://x.y/a" },
  lsp({ command: "x" }),
  option({ ...asked, more: 1 }),
  { monitors: [{ name: "a" }] },
  { channels: [{}] },
  { name: "a\u200bb" },
];

/** Whole texts, `NAME` being the plugin's own. */
const TEXTS = [
  '\uFEFF{"name":"NAME"}',
  '{"name":"NAME" // c\n}',
  '{"name":"NAME",}',
  '{"name":"NAME","skills":3,"skills":"./skills"}',
  '  \n{"name":"NAME"}',
  "[]",
  "",
  "null",
  "{}",
];

const MANIFESTS: readonly string[] = unique(
  [
    ...KEYS.flatMap((key) => VALUES.map((value) => ({ [key]: value }))),
    ...DEEPER,
    ...UNSAID,
  ].map((m) => JSON.stringify({ name: "NAME", ...m })),
).concat(TEXTS);

/** Which of `texts` the program takes: it offers the skill beside the manifest. */
function takenOf(texts: readonly string[], batch: number): readonly string[] {
  const at = join(tmp, `verdicts${batch}`);
  const dirs = texts.map((text, i) => {
    const dir = join(at, `v${i}`);
    write(dir, {
      [MANIFEST]: text.replace("NAME", `v${i}`),
      [`skills/v${i}/SKILL.md`]: headed(`v${i}`),
    });
    return dir;
  });
  const skills = listedWith(nowhere(`verdicts${batch}`), dirs).skill;
  const offered = new Set(skills.map((s) => s.slice(s.lastIndexOf(":") + 1)));
  return texts.filter((_, i) => offered.has(`v${i}`));
}

describe("any manifest", () => {
  it("is refused only where the program refuses it", () => {
    const taken = chunk(MANIFESTS, 150).flatMap(takenOf);
    const said = MANIFESTS.filter(
      (text) => claudeCodeManifest(text).kind === "read",
    );
    // THE CONTROL: some are taken and some are not.
    expect(taken).toContain('{"name":"NAME","author":3}');
    expect(taken).not.toContain('{"name":"NAME","skills":3}');
    // Guards (P0): a plugin that loads, called refused, loses its whole grade.
    expect(difference(taken, said)).toEqual([]);
    // Guards (#1735): a refused plugin graded, beyond the ones known.
    expect(new Set(difference(said, taken))).toEqual(
      new Set(UNSAID.map((m) => JSON.stringify({ name: "NAME", ...m }))),
    );
  }, 120_000);
});
