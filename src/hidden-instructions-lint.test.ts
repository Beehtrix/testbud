/**
 * `testbud lint` over a hand-edited compiled instruction file, in every place a
 * registered harness reads one and in a hidden folder no harness names.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

import { ADAPTERS } from "./adapter-registry.js";
import { placeIntegrityHeader } from "./core/integrity.js";
import { cleanupTmpDir, humanCliEnv, makeTmpDir } from "./core/test-utils.js";
import { runCliInProcess } from "./host/cli-in-process.io.js";
import { declaring } from "./testing/harness-list.test-support.js";

let dir = "";
beforeEach(() => {
  dir = makeTmpDir();
  writeFileSync(join(dir, "package.json"), '{"name":"x"}');
});
afterEach(() => {
  cleanupTmpDir(dir);
});

function put(at: string, text: string): void {
  mkdirSync(dirname(join(dir, at)), { recursive: true });
  writeFileSync(join(dir, at), text);
}

async function lint(): Promise<{ code: number; out: string }> {
  const r = await runCliInProcess(["lint"], {
    cwd: dir,
    env: humanCliEnv(process.env),
  });
  return { code: r.exitCode, out: `${r.stdout}${r.stderr}` };
}

/** Compiled text whose stamp is the hash of something else: edited since. */
const EDITED = placeIntegrityHeader(
  "# Rules\n",
  "0".repeat(16),
  "x.md.spec.ts",
);

const places = ADAPTERS.flatMap((adapter) =>
  (adapter.layout.folderInstructionFiles ?? []).flatMap((name) =>
    ["pkg", ".github"].map((folder) => ({ adapter, at: `${folder}/${name}` })),
  ),
);

test.each(places)(
  "$adapter.name: a hand edit to a compiled $at is fatal",
  async ({ adapter, at }) => {
    writeFileSync(join(dir, ".testbudrc.json"), declaring([adapter]));
    put(at, EDITED);
    const { code, out } = await lint();
    expect(code, out).toBe(2);
    // Guards: one line, though two searches can reach the file.
    expect(out.split(`${at} was edited`).length - 1, out).toBe(1);
  },
);

test.each(ADAPTERS.map((adapter) => ({ adapter })))(
  "$adapter.name: a hand-written file in a hidden folder is not judged",
  async ({ adapter }) => {
    writeFileSync(join(dir, ".testbudrc.json"), declaring([adapter]));
    put(adapter.layout.instructionFile, "# Rules\n");
    const before = await lint();
    put(`.cache/${adapter.layout.instructionFile}`, "# Vendored\n");
    // Guards: a tool's cache cannot make a repository start failing.
    expect(await lint()).toEqual(before);
  },
);
