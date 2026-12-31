/**
 * Which hooks an installed Codex plugin brings, by what its manifest's `hooks`
 * says, held to the real `codex` (0.153.0 and 0.180.0).
 *
 * Every place registers a hook that leaves a file with that place's name, so
 * the answer is what ran. The expected side is testbud's own reading. When this
 * fails, the reading is wrong or stale: fix `./hooks.ts` or `./manifest.ts`,
 * not the case.
 *
 * WHAT IT DOES NOT COVER: a file of hooks that Codex cannot parse, and a
 * project's own hooks (`./mcp-run-names.real-agent.test.ts` runs those).
 */
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { chunk, isDeepEqual, unique } from "remeda";
import { afterAll, describe, expect } from "vitest";

import { mapView } from "../../core/map-view.js";
import { cleanupTmpDir, makeTmpDir } from "../../core/test-utils.js";
import { hookBlocksOf } from "../../hook-blocks.js";
import { testOnAgent } from "../../testing/binaries.test-support.js";
import { STANDARD_HOOKS } from "./hooks.js";
import { codexLayout } from "./layout.js";
import { MANIFEST } from "./manifest.js";
import { codexRuntime } from "./runtime.js";
import { runSession } from "./scripted-session.test-support.js";

const tmp = makeTmpDir("codex-hook-loading");
afterAll(() => {
  cleanupTmpDir(tmp);
});

type Block = Readonly<Record<string, unknown>>;

/** What `hooks` may be, given a block of the manifest's own. */
const formsOf = (block: Block): Readonly<Record<string, unknown>> => ({
  "not written": undefined,
  "another file": "./h/other.json",
  "the standard file": `./${STANDARD_HOOKS}`,
  "the standard file with a dot": "./hooks/./hooks.json",
  "the standard file with two slashes": "./hooks//hooks.json",
  "a missing file": "./gone.json",
  "a folder": "./hooks",
  "a path without ./": "h/other.json",
  "a path outside": "../x.json",
  "a path through": "./h/../h/other.json",
  "two slashes": ".//h/other.json",
  "an empty text": "",
  null: null,
  "a number": 3,
  "a list of two files": ["./h/other.json", "./h/two.json"],
  "a list with the standard file": ["./h/other.json", `./${STANDARD_HOOKS}`],
  "a good path and one outside": ["./h/other.json", "../x"],
  "a list of a path outside": ["../x"],
  "a good path and a number": ["./h/other.json", 3],
  "an empty list": [],
  "a block under hooks": { hooks: block },
  "a block with a description": { description: "d", hooks: block },
  "a block with another key": { x: 1, hooks: block },
  "a block with no hooks around it": block,
  "an empty object": {},
  "a list of a block": [{ hooks: block }],
  "a list of a bare block": [block],
  "a list of both blocks": [{ hooks: block }, block],
  // Read by position, as a description and its hooks: nobody writes it.
  "a path and a bare block": ["./h/other.json", block],
  "a path and a block": ["./h/other.json", { hooks: block }],
});

/** Forms testbud reads otherwise than Codex, each with a standard file or not. */
const READ_OTHERWISE = [
  "a path and a bare block",
  "a path and a bare block, beside the standard file",
  "a path and a block, beside the standard file",
];

const CASES = Object.keys(formsOf({})).flatMap((form) => [
  { form, name: form, hasStandard: false },
  { form, name: `${form}, beside the standard file`, hasStandard: true },
]);
type Case = (typeof CASES)[number];

/** A plugin whose every place of hooks leaves its name in `ran`. */
function filesOf({ form, hasStandard }: Case, ran: string) {
  const leaving = (place: string): Block => ({
    SessionStart: [
      { hooks: [{ type: "command", command: `touch '${ran}/${place}'` }] },
    ],
  });
  const file = (place: string) => JSON.stringify({ hooks: leaving(place) });
  return {
    [MANIFEST]: JSON.stringify({
      name: "p",
      version: "1.0.0",
      hooks: formsOf(leaving("inline"))[form],
    }),
    "h/other.json": file("other"),
    "h/two.json": file("two"),
    ...(hasStandard ? { [STANDARD_HOOKS]: file("standard") } : {}),
  };
}

/** The places whose hooks testbud says the plugin runs. */
function readIn(files: Readonly<Record<string, string>>): readonly string[] {
  const { loaded } = hookBlocksOf(mapView(files, "/r"), {
    layout: codexLayout,
  });
  // Under an event Codex has: a block kept with a wrapper around it is not one.
  const places = loaded.flatMap(({ hooks }) =>
    [...JSON.stringify(hooks).matchAll(/^\{"SessionStart".*?\/(\w+)'/g)].map(
      (m) => m[1] ?? "",
    ),
  );
  return unique(places).sort((a, b) => a.localeCompare(b));
}

async function answersFor(one: Case) {
  const at = join(tmp, one.name.replaceAll(/\W+/g, "-"));
  const ran = join(at, "ran");
  mkdirSync(ran, { recursive: true });
  const files = filesOf(one, ran);
  await runSession({
    at,
    cwd: join(at, "repo"),
    plugins: [{ name: "p", files }],
  });
  const has = readdirSync(ran).sort((a, b) => a.localeCompare(b));
  return { name: one.name, has, says: readIn(files) };
}

type Answers = readonly Awaited<ReturnType<typeof answersFor>>[];

/** Four at a time: each is a session of its own. */
const allAnswers = (): Promise<Answers> =>
  chunk(CASES, 4).reduce<Promise<Answers>>(
    async (before, some) => [
      ...(await before),
      ...(await Promise.all(some.map(answersFor))),
    ],
    Promise.resolve([]),
  );

describe("the hooks of an installed plugin", () => {
  testOnAgent(codexRuntime)(
    "are the ones testbud reads, for every form of hooks",
    async () => {
      const answers = await allAnswers();
      // THE CONTROL: sessions that ran nothing would agree with empty readings.
      expect(new Set(answers.flatMap(({ has }) => has))).toEqual(
        new Set(["inline", "other", "standard", "two"]),
      );
      // Guards (P0): a hook charged that never runs, or one that runs unread.
      expect(
        answers
          .filter(({ has, says }) => !isDeepEqual(has, says))
          .map(({ name }) => name),
      ).toEqual(READ_OTHERWISE);
    },
    240_000,
  );
});
