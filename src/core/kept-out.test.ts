/**
 * `kept-out` — what a checkout lacks on purpose: a path the `.gitignore` files
 * keep out of git, and a local file beside its committed template.
 *
 * Reading one file's patterns is the `ignore` package's job and is not tested
 * here. What is ours is how several files combine, and real `git check-ignore`
 * is the judge of that.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { listingOfPaths } from "./instruction-imports.js";
import { hasTemplateSibling, keptOutBy } from "./kept-out.js";
import { cleanupTmpDir, makeTmpDir } from "./test-utils.js";

/** `.gitignore` texts by the repo-relative directory each sits in. */
type Ignores = Readonly<Record<string, string>>;

const judge = (files: Ignores) => keptOutBy({ gitignore: (dir) => files[dir] });

let repo: string;
beforeAll(() => {
  repo = makeTmpDir("kept-out");
});
afterAll(() => {
  cleanupTmpDir(repo);
});

/** Git in the scratch repository, with no setting of the machine it runs on. */
function git(args: readonly string[], input?: string) {
  return spawnSync(
    "git",
    ["-C", repo, "-c", "core.ignorecase=false", ...args],
    {
      input,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
      },
    },
  );
}

/**
 * The paths git keeps out. A path is a directory when it is one on disk: a
 * trailing `/` in the question makes git answer about the directory's content.
 */
function gitKeepsOut(files: Ignores, paths: readonly string[]): string[] {
  git(["init", "-q"]);
  for (const [dir, text] of Object.entries(files)) {
    const file = join(repo, dir, ".gitignore");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  const said = git(["check-ignore", "--stdin", "-z"], `${paths.join("\0")}\0`);
  // 0: some are ignored; 1: none is; anything else is git failing.
  expect(said.status, said.stderr).toBeLessThan(2);
  return said.stdout.split("\0").filter((p) => p !== "");
}

describe("keptOutBy", () => {
  const files: Ignores = {
    hand: "# c\n/root-only\nnode_modules/\n*.local.md\n**/generated/\n.vscode/*\n!.vscode/extensions.json\nBuild/\nlogs/\nlogs\nshut/\n",
    "hand/web": "/cache/\nstate.json\n!keep.local.md\n",
    "hand/shut": "!inside.md\n",
  };
  const IGNORED = [
    "hand/root-only/x.md",
    "hand/node_modules/kit/AGENTS.md",
    "hand/web/node_modules/kit/AGENTS.md",
    // Wildcards.
    "hand/notes.local.md",
    "hand/docs/generated/api.md",
    "hand/.vscode/settings.json",
    "hand/a/logs",
    "hand/web/cache/x.md",
    "hand/web/deep/state.json",
    // Its own `.gitignore` cannot bring back what sits under an ignored folder.
    "hand/shut/inside.md",
  ];
  const NOT_IGNORED = [
    "hand/web/root-only/x.md",
    "hand/cache/x.md",
    "hand/web/keep.local.md",
    "hand/.vscode/extensions.json",
    "hand/build/x.md",
    // `node_modules/` names a folder, never a file of that name.
    "hand/node_modules",
    "hand/docs/plan.md",
  ];

  it("agrees with git on both lists", () => {
    const all = [...IGNORED, ...NOT_IGNORED];
    const keptOut = judge(files);
    // Guards: the lists are git's own answer, not our reading of it …
    expect(gitKeepsOut(files, all)).toEqual(IGNORED);
    // … and ours is the same. A missed one is a false alarm.
    expect(all.filter((p) => keptOut(p, "file"))).toEqual(IGNORED);
  });

  it("stays silent in a folder that a deeper file brings back, unlike git", () => {
    const back: Ignores = { back: "cache/\n", "back/web": "!cache/\n" };
    // Guards: the one documented limit errs toward silence.
    expect(gitKeepsOut(back, ["back/web/cache/x.md"])).toEqual([]);
    expect(judge(back)("back/web/cache/x.md", "file")).toBe(true);
  });

  it("a path nobody can look at is kept out when either reading of it is", () => {
    const keptOut = judge({ "": "out/\n" });
    // Guards: a prose path that is not there may name a folder.
    expect(
      (["file", "dir", "either"] as const).map((kind) => keptOut("out", kind)),
    ).toEqual([false, true, true]);
  });

  it("nothing is kept out where there is no .gitignore", () => {
    expect(judge({})("a/b.md", "either")).toBe(false);
  });
});

describe("hasTemplateSibling", () => {
  const list = listingOfPaths([
    "notes/decisions.template.md",
    "config/.env.example",
    "config/app.json.dist",
    "config/README",
  ]);

  it.each([
    ["notes/decisions.md", true],
    ["config/.env", true],
    ["config/app.json", true],
    ["notes/plan.md", false],
    ["config/README.md", false],
    ["other/decisions.md", false],
  ] as const)("%s → %s", (path, hidden) => {
    // Guards: a template hides the file it is filled into, never a neighbour.
    expect(hasTemplateSibling(path, list)).toBe(hidden);
  });
});
