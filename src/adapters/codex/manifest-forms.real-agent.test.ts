/**
 * What a `plugin.json` may say, and what each way of saying it loads, held to
 * the real `codex`. The forms are laid out by table, not picked by hand: every
 * value under every key, so a form nobody thought of is still asked about.
 *
 *     FORMS     the ways to write `skills`, each in a plugin of one session
 *     VERDICTS  any value under any key: can the plugin be installed?
 *
 * WHEN IT FAILS, the reading is wrong or stale: fix `./manifest.ts` or
 * `./skills.ts`. A known difference is part of the expectation, so one that is
 * no longer true fails too. There is none for a plugin that installs and is
 * called refused: that takes a grade from a plugin people have.
 *
 * WHAT IT DOES NOT COVER: a plugin with no manifest of Codex's own, which Codex
 * installs too, off another harness's manifest or off none (0.180.0). testbud
 * calls no such repository a plugin for Codex.
 */
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import {
  chunk,
  difference,
  entries,
  isDeepEqual,
  isString,
  keys,
  sortBy,
} from "remeda";
import { afterAll, describe, expect } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../../core/test-utils.js";
import { answerFor } from "../../found-surfaces.js";
import { diskView } from "../../host/disk-view.io.js";
import { loadForScan } from "../../plugin-loader.js";
import { loadedFiles } from "../../read-surfaces.js";
import { repoOf, withSeen } from "../../surface-repo.js";
import { testOnAgent } from "../../testing/binaries.test-support.js";
import { codexLayout } from "./layout.js";
import { codexManifest, isRecord, MANIFEST } from "./manifest.js";
import { listedSkills } from "./offered-skills.js";
import { codexRuntime } from "./runtime.js";
import {
  installable,
  runSession,
  type Plugin,
} from "./scripted-session.test-support.js";

// The program reports real paths, and a Mac's temp folder is a link.
const tmp = realpathSync(makeTmpDir("codex-manifest-forms"));
afterAll(() => {
  cleanupTmpDir(tmp);
});

const skill = (name: string): string =>
  `---\nname: ${name}\ndescription: Use when asked for ${name}.\n---\nDo it.\n`;

const it = testOnAgent(codexRuntime);

// ── FORMS ──────────────────────────────────────────────────────────────────

/** What `skills` may be, over the files of {@link pluginOf}. */
const FORMS: Readonly<Record<string, unknown>> = {
  "not written": undefined,
  "its own folder": "./skills/",
  "a folder": "./c",
  "a folder with a slash": "./c/",
  "one skill": "./c/cust",
  "a skill's file": "./c/cust/SKILL.md",
  "a list of a folder": ["./c"],
  "a list of two": ["./c", "./d"],
  "its own folder and another": ["./skills", "./c"],
  "a folder twice": ["./c", "./c/"],
  "an empty list": [],
  "a missing folder": "./gone",
  "a list of a missing folder": ["./gone"],
  "a good path and a missing one": ["./c", "./gone"],
  "a good path and one outside": ["./c", "../out"],
  "a good path and one through": ["./c", "./d/../d"],
  "a good path and an empty one": ["./c", ""],
  "a good path and one without ./": ["./c", "d"],
  "a good path and a number": ["./c", 3],
  "a path without ./": "c",
  "a path outside": "../out",
  "a path through": "./c/../d",
  "an absolute path": "/c",
  "two slashes": ".//c",
  "a space before": " ./c",
  "the root": "./",
  "a dot": ".",
  "an empty text": "",
  null: null,
  "a number": 3,
  "an object": { a: "./c" },
  "a list of a list": [["./c"]],
  "a project's folder": "./.agents/skills",
  "a hidden folder of skills": "./skills/.hid",
  "a folder deep in its own": "./skills/1/2/3",
};

const PLUGINS = keys(FORMS).map((form, i) => ({ form, name: `p${String(i)}` }));

const pluginOf = ({ form, name }: (typeof PLUGINS)[number]): Plugin => ({
  name,
  files: {
    [MANIFEST]: JSON.stringify({ name, skills: FORMS[form] }),
    "SKILL.md": skill("root"),
    "skills/def/SKILL.md": skill("def"),
    "skills/def/in/it/SKILL.md": skill("it"),
    "skills/.hid/hid/SKILL.md": skill("hid"),
    "skills/1/2/3/4/5/six/SKILL.md": skill("six"),
    "skills/1/2/3/4/5/6/seven/SKILL.md": skill("seven"),
    "c/cust/SKILL.md": skill("cust"),
    "d/other/SKILL.md": skill("other"),
    ".agents/skills/proj/SKILL.md": skill("proj"),
  },
});

const inOrder = (names: readonly string[]): readonly string[] =>
  sortBy(names, (name) => name);

function write(root: string, { files }: Plugin): string {
  for (const [path, text] of entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** The skills testbud says an installed plugin at `root` brings. */
function readAt(root: string): readonly string[] {
  const view = diskView(root);
  const { entries: found, seen } = loadForScan(view, codexLayout);
  const listed = loadedFiles(found, view.root);
  const { plugin } = answerFor("skill", listed.skill, {
    view,
    layout: codexLayout,
    roots: [],
    dialect: {},
    repo: withSeen(repoOf({ view }), seen),
  });
  return (plugin?.skills ?? []).map(({ path }) => basename(dirname(path)));
}

/** The skills Codex offers of the plugin called `name`. */
const offeredOf = (items: readonly string[], name: string): readonly string[] =>
  inOrder(
    items
      .filter((item) => item.startsWith(`${name}:`))
      .map((item) => item.slice(name.length + 1)),
  );

/**
 * The file is read and graded, as the project's: testbud gives a file in a
 * project's own folder to the project's session only.
 */
const CREDITED_ELSE = ["a project's folder"];

describe("each form of skills", () => {
  it("brings an installed plugin the skills testbud reads", async () => {
    const at = join(tmp, "forms");
    const plugins = PLUGINS.map((p) => ({ ...p, plugin: pluginOf(p) }));
    const { requests } = await runSession({
      at,
      cwd: join(at, "repo"),
      plugins: plugins.map(({ plugin }) => plugin),
    });
    const facts = listedSkills(requests.at(0));
    if (!facts.observable) throw new Error(facts.why);
    const answers = plugins.map(({ form, name, plugin }) => ({
      form,
      has: offeredOf(facts.items, name),
      says: inOrder(readAt(write(join(tmp, "read", name), plugin))),
    }));
    // THE CONTROL: a session with nothing would agree with an empty reading.
    expect(answers[0]?.has).toEqual(["def", "it", "six"]);
    // Guards (P0, #1747): a grade for a skill nobody has, or none for one they do.
    expect(
      answers.filter(
        ({ form, has, says }) =>
          !CREDITED_ELSE.includes(form) && !isDeepEqual(has, says),
      ),
    ).toEqual([]);
    expect(
      answers
        .filter(({ has, says }) => !isDeepEqual(has, says))
        .map(({ form }) => form),
    ).toEqual(CREDITED_ELSE);
  }, 60_000);
});

// ── VERDICTS ───────────────────────────────────────────────────────────────

/** Every key a manifest may have, those that take anything included. */
const KEYS = [
  ...["version", "description", "author", "homepage", "repository", "zz"],
  ...["license", "keywords", "skills", "mcpServers", "apps", "hooks"],
  ...["interface", "agents", "commands"],
];

/** The keys of the plugin's page. */
const PAGE = [
  ...["displayName", "shortDescription", "longDescription", "developerName"],
  ...["category", "capabilities", "websiteURL", "websiteUrl", "brandColor"],
  ...["privacyPolicyURL", "termsOfServiceURL", "composerIcon", "logo"],
  ...["logoDark", "screenshots", "defaultPrompt", "zz"],
];

const VALUES: readonly unknown[] = [
  ...[3, true, null, "", "x", [], ["x"], [3], {}, { a: "b" }, { a: 3 }],
];

const VERSIONS = [
  ...["1", "1.0.0", "v1", "latest", "1.0.0+b", " 1", "1.0.0\n", "1 0", " "],
  ...["a/b", "../x", "é", ".."],
];

/** `NAME` is the plugin's own. */
const named = (fields: object): string =>
  JSON.stringify({ name: "NAME", ...fields });

const TEXTS = [
  ...["{}", "[]", "", "null", "3", '"x"', '\uFEFF{"name":"NAME"}'],
  '{"name":"NAME" /* c */}',
  '{"name":"NAME",}',
  '{"name":"NAME"} x',
  '{"name":"NAME","x":01}',
  '{"name":"NAME","x":1e999}',
  '{"name":"NAME","x":"\t"}',
  '{"name":"NAME","x":1,"x":2}',
  "{'name':'NAME'}",
  '  \n{"name":"NAME"}\n',
];

/** Refused by Codex and not said by testbud: the parser's own strictness. TODO(#1738). */
const UNSAID = [
  "[null]",
  '{"name":"NAME","version":"1","version":"1"}',
  '{"name":"NAME","name":"NAME"}',
  '{"name":"NAME","description":"\\ud800"}',
  ...[[3], [{}]].map((page) => named({ interface: page })),
];

const MANIFESTS: readonly string[] = [
  ...KEYS.flatMap((key) => VALUES.map((value) => ({ [key]: value }))),
  ...PAGE.flatMap((key) =>
    VALUES.map((value) => ({ interface: { [key]: value } })),
  ),
  ...VERSIONS.map((version) => ({ version })),
]
  .map(named)
  .concat(TEXTS, UNSAID);

/** Manifests whose `name` is the point: the marketplace calls each by it. */
const NAMES: readonly unknown[] = [
  ...["a b", "a.b", "a_b", "Ab", "a-", "a+b", "a/b", "é", "..", " p", "a:b"],
  ...[3, true, null, "", [], {}],
];

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A plugin for `text`, called by its own name when it has one. */
function called(text: string, i: number): Plugin {
  const name = `v${String(i)}`;
  const manifest = text.replaceAll("NAME", name);
  const held = parsed(manifest);
  const own = isRecord(held) ? held["name"] : undefined;
  return {
    name: isString(own) && own !== "" ? own : name,
    files: { [MANIFEST]: manifest, "skills/a/SKILL.md": skill("a") },
  };
}

/** Which of `texts` Codex installs; four homes, so four at a time. */
async function takenOf(texts: readonly string[]): Promise<readonly string[]> {
  const parts = chunk(texts, Math.ceil(texts.length / 4));
  const taken = await Promise.all(
    parts.map((part, n) =>
      installable(join(tmp, `verdicts${String(n)}`), part.map(called)),
    ),
  );
  return texts.filter((_, i) => taken.flat()[i]);
}

describe("any manifest", () => {
  it("is refused only where Codex refuses it", async () => {
    const texts = [
      ...MANIFESTS,
      ...NAMES.map((name) => JSON.stringify({ name })),
    ];
    const taken = await takenOf(texts);
    const said = texts.filter((text) => codexManifest(text).kind === "read");
    // THE CONTROL: some are taken and some are not.
    expect(taken).toContain(named({ author: 3 }));
    expect(taken).not.toContain(named({ version: 3 }));
    // Guards (P0): a plugin people have, called refused, loses its whole grade.
    expect(difference(taken, said)).toEqual([]);
    // Guards (#1747): a refused plugin graded, beyond the ones known.
    expect(new Set(difference(said, taken))).toEqual(new Set(UNSAID));
  }, 120_000);
});
