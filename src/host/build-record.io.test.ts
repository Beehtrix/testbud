/** A build older than its source is refused, by what the real compiler records. */
import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { cleanupTmpDir, makeTmpDir } from "../core/test-utils.js";
import { layDown } from "../testing/mcp-repositories.test-support.js";
import { assertFreshBuild } from "./build-record.io.js";

const REPO = resolve(import.meta.dirname, "..", "..");
const TSC = join(REPO, "node_modules", "typescript", "bin", "tsc");
const tmp = makeTmpDir("build-record");
afterAll(() => {
  cleanupTmpDir(tmp);
});

const tsc = (...args: readonly string[]): void => {
  execFileSync(process.execPath, [TSC, "-p", tmp, ...args]);
};
const check = (): void => {
  assertFreshBuild(tmp);
};
const write = (file: string, text: string): void => {
  writeFileSync(join(tmp, file), text);
};

/** A project on the repository's own compiler settings, just built. */
function buildAfresh(): void {
  rmSync(join(tmp, "dist"), { recursive: true, force: true });
  layDown(tmp, {
    // The repository's own settings, so a record they stop writing fails here.
    "tsconfig.json": JSON.stringify({
      extends: join(REPO, "tsconfig.json"),
      compilerOptions: {
        rootDir: "src",
        outDir: "dist",
        tsBuildInfoFile: "dist/tsconfig.tsbuildinfo",
        types: [],
      },
      include: ["src/**/*.ts"],
    }),
    "package.json": "{}",
    "src/a.ts": "export const a = 1;\n",
    "src/a.test.ts": "export const t = 1;\n",
  });
  tsc();
}

describe("a build and the source beside it", () => {
  beforeEach(buildAfresh);

  it("is accepted as built, and after an edit to a test", () => {
    expect(check).not.toThrow();
    write("src/a.test.ts", "export const t = 2;\n");
    expect(check).not.toThrow();
  });

  // Guards: a test that runs `dist/` and passes on code that is not in it.
  it.each([
    [
      "an edited file",
      () => {
        write("src/a.ts", "export const a = 2;\n");
      },
    ],
    [
      "a deleted file",
      () => {
        rmSync(join(tmp, "src/a.ts"));
      },
    ],
    [
      "a check that built nothing",
      () => {
        write("src/a.ts", "export const a = 2;\n");
        tsc("--noEmit");
      },
    ],
    [
      "no build",
      () => {
        rmSync(join(tmp, "dist"), { recursive: true });
      },
    ],
  ])("is refused after %s, with the command to run", (_, change) => {
    change();
    expect(check).toThrow("npm run build");
  });

  it("is accepted again once rebuilt", () => {
    write("src/a.ts", "export const a = 2;\n");
    tsc();
    expect(check).not.toThrow();
  });
});
