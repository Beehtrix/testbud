/**
 * What a `plugin.json` may say, and what each way of saying it loads, held to
 * the real `copilot`. Every value under every key is asked about, each manifest
 * in a plugin of its own; one session then says which skills came.
 *
 * WHEN IT FAILS, the reading is wrong or stale: fix
 * `./copilot-manifest.test-support.ts` or `./copilot-load.test-support.ts`.
 */
import { realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { chunk, isDeepEqual, isString, sortBy } from "remeda";
import { afterAll, describe, expect } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../core/test-utils.js";
import { diskView } from "../host/disk-view.io.js";
import { loadForScan } from "../plugin-loader.js";
import { loadedFiles, readSurfaces } from "../read-surfaces.js";
import { programOf } from "./agent-programs.test-support.js";
import { testOnAgent } from "./binaries.test-support.js";
import {
  COPILOT_MANIFESTS,
  copilotManifest,
} from "./copilot-manifest.test-support.js";
import {
  copilotHas,
  copilotRefuses,
} from "./copilot-offered-skills.test-support.js";
import { copilotPrototype } from "./copilot-prototype.test-support.js";
import { layDown } from "./mcp-repositories.test-support.js";

// The program reports real paths, and a Mac's temp folder is a link.
const tmp = realpathSync(makeTmpDir("copilot-manifest"));
afterAll(() => {
  cleanupTmpDir(tmp);
});

const KEYS = [
  ...["version", "description", "author", "keywords", "mcpServers"],
  ...["hooks", "agents", "zz"],
];
const VALUES: readonly unknown[] = [3, null, "", [3], {}];
const SKILLS: readonly unknown[] = [
  ...[...VALUES, true, [], ["x"], { a: "b" }, "./c", "c", "./c/cust", "./"],
  ...["./gone", "./c/cust/SKILL.md", ["./c", "d/"], ["./skills", "./c"]],
  ...[{ paths: ["./c"] }, "../out", "/c", ["./c", "../out"], "./c/../../y"],
];

/** `NAME` is the plugin's own. */
const named = (fields: object): string =>
  JSON.stringify({ name: "NAME", ...fields });

const TEXTS: readonly string[] = [
  ...["{}", "[]", "null", "3", "", '\uFEFF{"name":"NAME"}'],
  ...['{"name":"NAME"} x', '{"name":"NAME",}', '{"name":"NAME" /* c */}'],
  named({}),
  ...KEYS.flatMap((key) => VALUES.map((value) => named({ [key]: value }))),
  ...SKILLS.map((skills) => named({ skills })),
];

const FOLDERS = {
  "SKILL.md": "root",
  "skills/def/SKILL.md": "def",
  "skills/def/in/SKILL.md": "in",
  "skills/g/nest/SKILL.md": "nest",
  "skills/.hid/SKILL.md": "hid",
  "c/cust/SKILL.md": "cust",
  "d/other/SKILL.md": "other",
  // Beside a manifest, where no plugin's skill loads from.
  ".plugin/skills/stray/SKILL.md": "stray",
};

interface Asked {
  readonly says: string;
  /** Its folder, and the start of the name of each of its skills. */
  readonly id: string;
  readonly files: Readonly<Record<string, string>>;
}

const pluginOf = (
  says: string,
  id: string,
  manifests: Readonly<Record<string, string>>,
): Asked => ({
  says,
  id,
  files: {
    ...Object.fromEntries(
      Object.entries(FOLDERS).map(([path, name]) => [
        path,
        `---\nname: ${id}-${name}\ndescription: Use for ${name}.\n---\nDo it.\n`,
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(manifests).map(([path, text]) => [
        path,
        text.replaceAll("NAME", id),
      ]),
    ),
  },
});

/** Two manifests at once: the first of {@link COPILOT_MANIFESTS} is the one read. */
const PAIRS = COPILOT_MANIFESTS.flatMap((first, i) =>
  COPILOT_MANIFESTS.slice(i + 1).map((second) => ({ first, second })),
);

const ASKED: readonly Asked[] = [
  ...TEXTS.map((text, i) =>
    pluginOf(text, `q${String(i)}`, { "plugin.json": text }),
  ),
  ...PAIRS.map(({ first, second }, i) =>
    pluginOf(`${first} beside ${second}`, `r${String(i)}`, {
      [first]: named({ skills: "./c" }),
      [second]: named({ skills: "./d" }),
    }),
  ),
];

const inOrder = (names: readonly string[]): readonly string[] =>
  sortBy(names, (name) => name);

/** The skills testbud says an installed plugin at `root` brings. */
function readAt(root: string): readonly string[] {
  const { layout, dialect } = copilotPrototype;
  const view = diskView(root);
  const { skill } = readSurfaces(
    loadedFiles(loadForScan(view, layout).entries, view.root),
    { view, layout, dialect, roots: [] },
  );
  return skill
    .map(({ entry: { path } }) => path)
    .filter((path) => !path.startsWith("."))
    .map((path) => (path === "SKILL.md" ? "root" : basename(dirname(path))));
}

/** What the real program makes of a few plugins, all installed in one home. */
async function answersOf(part: readonly Asked[], home: string) {
  const refusals = new Map<string, string>();
  for (const { id, files } of part) {
    const at = join(tmp, "plugins", id);
    layDown(at, files);
    const why = await copilotRefuses(at, home);
    if (why !== null) refusals.set(id, why);
  }
  const { skills } = await copilotHas({ cwd: tmp, home });
  return part.map(({ says, id }) => ({
    says,
    isRefused: refusals.has(id),
    has: inOrder(
      skills.flatMap((name) => name.split(`${id}-`).slice(1).filter(isString)),
    ),
    reads: inOrder(readAt(join(tmp, "plugins", id))),
  }));
}

describe("each manifest of a plugin", () => {
  testOnAgent(programOf(copilotPrototype))(
    "is refused where copilot refuses it, and brings what testbud reads",
    async () => {
      const parts = chunk(ASKED, Math.ceil(ASKED.length / 4));
      const answers = (
        await Promise.all(
          parts.map((part, n) =>
            answersOf(part, join(tmp, `home${String(n)}`)),
          ),
        )
      ).flat();
      // THE CONTROL: one is taken with its skills, one is refused.
      const answerTo = (says: string) => answers.find((a) => a.says === says);
      expect(answerTo(named({}))?.has).toEqual(["def", "nest"]);
      expect(answerTo("null")?.isRefused).toBe(true);
      // Guards (P0): a plugin people have, called refused; and a refused one graded.
      expect(
        answers.filter(
          ({ says, isRefused }, i) =>
            i < TEXTS.length &&
            isRefused !== (copilotManifest(says).kind === "refused"),
        ),
      ).toEqual([]);
      // Guards: a grade for a skill nobody has, or none for one they do.
      expect(
        answers.filter(({ has, reads }) => !isDeepEqual(has, reads)),
      ).toEqual([]);
    },
    120_000,
  );
});
