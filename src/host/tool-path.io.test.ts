/** `audit` asks the machine's own tools, whatever directories a runner put first on `PATH`. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";

import { cleanupTmpDir, makeTmpDir } from "../core/test-utils.js";
import {
  lookUpToolsOutside,
  pathOutside,
  withUserPath,
  type PathFacts,
} from "./tool-path.io.js";

const facts = (over: Partial<PathFacts> = {}): PathFacts => ({
  home: "/home/me",
  checkoutAt: (p) => (p === "/home/me/work/app" ? [p] : []),
  real: (p) => p,
  ...over,
});
const kept = (
  entries: readonly string[],
  places: readonly string[],
  over?: Partial<PathFacts>,
): readonly string[] =>
  pathOutside(entries.join(delimiter), places, facts(over)).split(delimiter);

describe("pathOutside", () => {
  const app = "/home/me/work/app";

  it("drops what the project holds, from a subfolder too, and keeps the rest in order", () => {
    expect(
      kept(
        [
          `${app}/packages/a/node_modules/.bin`,
          `${app}/bin`,
          "/home/me/work/node_modules/.bin",
          "/home/me/.npm/_npx/1/node_modules/.bin",
          "/home/me/work/app-tools/bin",
          "/usr/bin",
        ],
        [`${app}/packages/a`],
      ),
    ).toEqual([
      "/home/me/.npm/_npx/1/node_modules/.bin",
      "/home/me/work/app-tools/bin",
      "/usr/bin",
    ]);
  });

  it("drops relative and empty entries", () => {
    expect(kept(["", ".", "bin", "/usr/bin"], [app])).toEqual(["/usr/bin"]);
  });
});

describe("pathOutside, in unusual layouts", () => {
  // Guards: an audit that no longer finds a `claude` installed under the home directory.
  it.each([
    ["started from home", "/home/me", {}],
    ["started from /", "/", {}],
    [
      "home kept in git",
      "/home/me/proj",
      { checkoutAt: (p: string) => (p === "/home/me" ? [p] : []) },
    ],
    [
      "home kept in git, reached through a link",
      "/home/me/proj",
      {
        checkoutAt: (p: string) => (p === "/home/me" ? [p] : []),
        real: (p: string) => p.replace("/home/me", "/data/me"),
      },
    ],
  ])("keeps the user's own directories: %s", (_, place, over) => {
    expect(kept(["/home/me/.local/bin"], [place], over)).toEqual([
      "/home/me/.local/bin",
    ]);
  });

  it("drops what an outer checkout holds, and a worktree's main checkout", () => {
    const checkouts = new Map([
      ["/outer", ["/outer"]],
      ["/outer/tree", ["/outer/tree", "/main"]],
    ]);
    const checkoutAt = (p: string): readonly string[] => checkouts.get(p) ?? [];
    expect(
      kept(["/outer/bin", "/main/bin", "/usr/bin"], ["/outer/tree/sub"], {
        checkoutAt,
      }),
    ).toEqual(["/usr/bin"]);
  });

  it("sees through a link, in either direction", () => {
    const app = "/home/me/work/app";
    const real = (p: string): string =>
      p.replace("/link", app).replace(`${app}/out`, "/opt/out");
    expect(
      kept(["/link/bin", `${app}/out`, "/usr/bin"], [app], { real }),
    ).toEqual(["/usr/bin"]);
  });
});

describe("the process PATH", () => {
  const before = process.env.PATH;
  afterEach(() => {
    process.env.PATH = before;
  });

  it("is narrowed, and handed back whole for the work a user agreed to", async () => {
    const own = join(resolve("."), "node_modules", ".bin");
    const whole = [own, before].join(delimiter);
    process.env.PATH = whole;
    lookUpToolsOutside(["."]);
    const narrowed = process.env.PATH;
    expect(narrowed.split(delimiter)).not.toContain(own);
    expect(await withUserPath(() => Promise.resolve(process.env.PATH))).toBe(
      whole,
    );
    await expect(
      withUserPath(() => Promise.reject(new Error("failed"))),
    ).rejects.toThrow("failed");
    expect(process.env.PATH).toBe(narrowed);
  });
});

describe("a linked worktree", () => {
  const before = process.env.PATH;
  const dir = makeTmpDir("tool-path-worktree");
  afterEach(() => {
    process.env.PATH = before;
    cleanupTmpDir(dir);
  });

  it("is one project with its main checkout", async () => {
    const main = join(dir, "main");
    const tree = join(dir, "tree");
    mkdirSync(main);
    const git = (...args: readonly string[]): void => {
      const user = ["-c", "user.name=t", "-c", "user.email=t@t"];
      const run = spawnSync("git", [...user, ...args], { cwd: main });
      expect(run.status).toBe(0);
    };
    git("init", "-q");
    git("commit", "-q", "--allow-empty", "-m", "init");
    git("worktree", "add", "-q", tree);
    vi.resetModules();
    const fresh = await import("./tool-path.io.js");
    const absent = join(dir, "absent");
    process.env.PATH = [join(main, "bin"), absent].join(delimiter);
    fresh.lookUpToolsOutside([tree]);
    expect(process.env.PATH).toBe(absent);
  });
});

describe("at the edges", () => {
  const before = process.env.PATH;
  afterEach(() => {
    process.env.PATH = before;
  });

  // Guards: an empty PATH, which a shell reads as the current directory.
  it("never leaves PATH empty", async () => {
    vi.resetModules();
    const fresh = await import("./tool-path.io.js");
    process.env.PATH = resolve("node_modules/.bin");
    fresh.lookUpToolsOutside(["."]);
    expect(process.env.PATH).toBe(dirname(process.execPath));
  });

  it("leaves an unset PATH unset, and the work's PATH alone", async () => {
    vi.resetModules();
    const fresh = await import("./tool-path.io.js");
    delete process.env.PATH;
    fresh.lookUpToolsOutside(["."]);
    expect(process.env.PATH).toBeUndefined();
    process.env.PATH = "/usr/bin";
    expect(
      await fresh.withUserPath(() => Promise.resolve(process.env.PATH)),
    ).toBe("/usr/bin");
  });
});

describe("testbud audit", () => {
  const dir = makeTmpDir("tool-path");
  const names = ["git", "npm", "claude"] as const;
  /** A folder of stand-ins that each leave a mark when they are started. */
  const standIns = (bin: string, marks: string): void => {
    mkdirSync(bin, { recursive: true });
    mkdirSync(marks, { recursive: true });
    for (const name of names) {
      writeFileSync(join(bin, name), `#!/bin/sh\n: > "${marks}/${name}"\n`);
      chmodSync(join(bin, name), 0o755);
    }
  };
  afterEach(() => {
    cleanupTmpDir(dir);
  });

  it("asks the machine's git, npm and claude, not the project's", () => {
    const project = join(dir, "project");
    const own = join(project, "node_modules", ".bin");
    const machine = join(dir, "machine");
    standIns(own, join(dir, "asked-project"));
    standIns(machine, join(dir, "asked-machine"));
    mkdirSync(join(project, ".git"));
    writeFileSync(join(project, "CLAUDE.md"), "# Project\n");
    const run = spawnSync(process.execPath, [resolve("dist/cli.js"), "audit"], {
      cwd: project,
      encoding: "utf-8",
      env: {
        ...process.env,
        PATH: [own, machine, process.env.PATH].join(delimiter),
      },
    });
    expect(run.status).toBe(0);
    const asked = (by: string): readonly string[] =>
      names.filter((n) => existsSync(join(dir, by, n)));
    expect(asked("asked-project")).toEqual([]);
    // Guards: a pass because nothing was asked at all.
    expect(asked("asked-machine")).toContain("git");
    expect(asked("asked-machine")).toContain("npm");
  });
});
