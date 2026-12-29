/**
 * The Action's capability gate (action.yml, `capability-diff` and
 * `fail-on-widen`), by RUNNING its step against small real git repositories.
 *
 * The property held (#1087): with `fail-on-widen` a pull request that was not
 * compared never passes, and a healthy run never fails. `npx` is a stub that
 * lists the base tree it was given and prints what the case says; the paragraph
 * it prints comes from the real `formatCapabilityDiff`, so a reworded one the
 * step can no longer read fails here. `gh` is a stub that keeps the comment.
 */
import { afterAll, beforeAll, describe, it } from "vitest";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Schema } from "effect";
import { load } from "js-yaml";

import {
  diffCapabilities,
  formatCapabilityDiff,
} from "./core/capability-diff.js";
import type { HarnessCapabilities } from "./core/generate-harness.js";

const Action = Schema.Struct({
  runs: Schema.Struct({
    steps: Schema.Array(
      Schema.Struct({
        run: Schema.String,
        env: Schema.Record(Schema.String, Schema.String),
      }),
    ),
  }),
});
const step = Schema.decodeUnknownSync(Action)(
  load(readFileSync(resolve(import.meta.dirname, "..", "action.yml"), "utf-8")),
).runs.steps[0];
const script = step?.run ?? "";

const reader: HarnessCapabilities = {
  readOnly: ["Read"],
  sideEffecting: [],
  unknown: [],
  purity: "pure",
};
const writer: HarnessCapabilities = {
  ...reader,
  sideEffecting: ["Bash"],
  purity: "unrestricted",
};
const says = (a: HarnessCapabilities, b: HarnessCapabilities): string =>
  formatCapabilityDiff(diffCapabilities(a, b));
const UNCHANGED = says(reader, reader);
const WIDENED = says(reader, writer);
const NARROWED = says(writer, reader);
/** What `audit` prints around the paragraph. */
const audit = (paragraph: string): string =>
  `rings\n\n${paragraph}\n\nℹ Executing checks skipped\n`;

const AGENT = "tools/agents/worker.md";
const NOT_EVALUATED = /Capability diff NOT evaluated: (.+)/;

const gitEnv = {
  PATH: process.env["PATH"] ?? "",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};
const git = (cwd: string, ...args: readonly string[]): string =>
  execFileSync("git", args, {
    cwd,
    env: gitEnv,
    encoding: "utf-8",
    stdio: "pipe",
  }).trim();

function commit(repo: string, files: Readonly<Record<string, string>>): string {
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), body);
  }
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "c");
  return git(repo, "rev-parse", "HEAD");
}

let root = "";
let origin = "";
let base = "";
let next = 0;

const STUB_NPX = `#!/bin/bash
printf '%s\\n' "$*" >> "$LOG_DIR/npx.log"
for arg in "$@"; do
  case "$arg" in --capability-diff=*)
    (cd "\${arg#*=}" && find . -type f) > "$LOG_DIR/before.log"
    printf '%s' "$STUB_CAP"
    exit "$STUB_CAP_EXIT" ;;
  esac
done
exit "\${STUB_MAIN_EXIT:-0}"
`;
const STUB_GH = `#!/bin/bash
for arg in "$@"; do
  case "$arg" in body=*) printf '%s' "\${arg#body=}" > "$LOG_DIR/comment.md" ;; esac
done
`;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "testbud-action-gate-"));
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, "bin", "npx"), STUB_NPX, { mode: 0o755 });
  writeFileSync(join(root, "bin", "gh"), STUB_GH, { mode: 0o755 });
  writeFileSync(join(root, "step.sh"), script);
  origin = join(root, "origin");
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  base = commit(origin, {
    [AGENT]: "agent\n",
    ".gitattributes": "agents export-ignore\n",
    "package.json": JSON.stringify({ name: "c" }),
  });
  commit(origin, { "new/README.md": "head\n" });
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A checkout of the pull request's head: with the base commit, or without it. */
function checkout(depth: "full" | "shallow"): string {
  next += 1;
  const dir = join(root, `repo-${String(next)}`);
  const shallow = depth === "shallow" ? ["--depth=1"] : [];
  git(root, "clone", "-q", ...shallow, `file://${origin}`, dir);
  return dir;
}
const unreachable = (repo: string): string => {
  git(repo, "remote", "set-url", "origin", join(root, "no-such-origin"));
  return repo;
};

interface Case {
  readonly repo: string;
  readonly cwd?: string;
  /** What the capability audit prints, and its exit code. */
  readonly prints?: string;
  readonly exits?: number;
  readonly payload?: string;
  readonly env?: Readonly<Record<string, string>>;
}
interface Ran {
  readonly status: number;
  readonly stdout: string;
  readonly comment: string;
  readonly output: string;
  /** The argv of the capability audit, or undefined when it did not run. */
  readonly audited: string | undefined;
  readonly before: readonly string[];
}

const readIf = (path: string): string =>
  existsSync(path) ? readFileSync(path, "utf-8") : "";

function run(c: Case): Ran {
  const logs = `${c.repo}-logs`;
  mkdirSync(logs);
  const event = join(logs, "event.json");
  writeFileSync(
    event,
    c.payload ??
      JSON.stringify({ pull_request: { number: 7, base: { sha: base } } }),
  );
  const ran = spawnSync("bash", [join(root, "step.sh")], {
    cwd: join(c.repo, c.cwd ?? "."),
    encoding: "utf-8",
    env: {
      ...gitEnv,
      PATH: `${join(root, "bin")}:${gitEnv.PATH}`,
      HOME: root,
      LOG_DIR: logs,
      GITHUB_OUTPUT: join(logs, "out"),
      GITHUB_EVENT_NAME: "pull_request",
      GITHUB_EVENT_PATH: event,
      GITHUB_REPOSITORY: "o/r",
      GH_TOKEN: "stub",
      TESTBUD_COMMANDS: step?.env["TESTBUD_COMMANDS"] ?? "",
      TESTBUD_AUDIT_SUMMARY: "false",
      TESTBUD_CAPABILITY_DIFF: "true",
      TESTBUD_FAIL_ON_WIDEN: "true",
      STUB_CAP: c.prints ?? audit(UNCHANGED),
      STUB_CAP_EXIT: String(c.exits ?? 0),
      ...c.env,
    },
  });
  return {
    status: ran.status ?? 1,
    stdout: ran.stdout,
    comment: readIf(join(logs, "comment.md")),
    output: readIf(join(logs, "out")),
    audited: readIf(join(logs, "npx.log"))
      .split("\n")
      .find((l) => l.includes("--capability-diff=")),
    before: readIf(join(logs, "before.log")).split("\n"),
  };
}

function assertGreen(r: Ran): void {
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.output, /valid=true/);
  assert.doesNotMatch(r.stdout, /::(error|warning)::/);
  assert.doesNotMatch(r.comment, NOT_EVALUATED);
}

describe("action.yml capability gate: a healthy run stays green", () => {
  it("an unchanged surface, and says nothing in the comment", () => {
    const r = run({ repo: checkout("full") });
    assertGreen(r);
    assert.match(r.audited ?? "", /--fail-on-widen/);
    assert.ok(r.before.includes(`./${AGENT}`), r.before.join());
    assert.doesNotMatch(r.comment, /Capability/);
  });

  it("no subagents on either side", () => {
    const none = { ...reader, readOnly: [] };
    assertGreen(
      run({ repo: checkout("full"), prints: audit(says(none, none)) }),
    );
  });

  it("a base commit already in the checkout while the fetch fails", () => {
    assertGreen(run({ repo: unreachable(checkout("full")) }));
  });

  it("a shallow checkout whose base can be fetched", () => {
    const r = run({ repo: checkout("shallow") });
    assertGreen(r);
    assert.ok(r.before.includes(`./${AGENT}`), r.before.join());
  });

  it("does not make a full checkout shallow", () => {
    const repo = checkout("full");
    run({ repo });
    assert.equal(git(repo, "rev-parse", "--is-shallow-repository"), "false");
  });

  it("a narrowed surface, shown in the comment", () => {
    const r = run({ repo: checkout("full"), prints: audit(NARROWED) });
    assertGreen(r);
    assert.ok(r.comment.includes(NARROWED), r.comment);
  });
});

describe("action.yml capability gate: an event with no pull request to compare", () => {
  for (const event of ["push", "schedule", "workflow_dispatch"])
    it(`a ${event} event, which has no base, with a notice`, () => {
      const r = run({
        repo: checkout("full"),
        payload: "{}",
        env: { GITHUB_EVENT_NAME: event },
      });
      assertGreen(r);
      assert.equal(r.audited, undefined);
      assert.match(r.stdout, new RegExp(`::notice::.*fail-on-widen.*${event}`));
    });

  it("a pull_request_target event, with a warning: that gate checks nothing", () => {
    const r = run({
      repo: checkout("full"),
      env: { GITHUB_EVENT_NAME: "pull_request_target" },
    });
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /::warning::.*fail-on-widen.*pull_request_target/);
  });
});

/** The base side holds the same files the checkout does, so nothing reads as gained. */
describe("action.yml capability gate: the base it compares with", () => {
  it("is the same folder when working-directory is a subfolder", () => {
    const r = run({ repo: checkout("full"), cwd: "tools" });
    assertGreen(r);
    // Guards: `git archive` in a subfolder drops the prefix, so the base looked
    // empty and every agent read as gained.
    assert.ok(r.before.includes("./agents/worker.md"), r.before.join());
  });

  it("is empty when the pull request adds the working-directory", () => {
    const r = run({ repo: checkout("full"), cwd: "new" });
    assertGreen(r);
    assert.deepEqual(r.before, [""]);
  });
});

describe("action.yml capability gate: a widening", () => {
  it("fails with fail-on-widen, and shows the diff", () => {
    const r = run({ repo: checkout("full"), prints: audit(WIDENED), exits: 1 });
    assert.equal(r.status, 1);
    assert.match(r.output, /valid=false/);
    assert.ok(r.comment.includes(WIDENED), r.comment);
    // Guards: the command that passed was reported as the one that failed.
    assert.doesNotMatch(r.comment, /testbud lint` failed/);
  });

  it("fails with fail-on-widen alone: it implies the comparison", () => {
    const r = run({
      repo: checkout("full"),
      prints: audit(WIDENED),
      exits: 1,
      env: { TESTBUD_CAPABILITY_DIFF: "false" },
    });
    assert.equal(r.status, 1);
    assert.ok(r.comment.includes(WIDENED), r.comment);
  });

  it("passes without fail-on-widen, and shows the diff", () => {
    const r = run({
      repo: checkout("full"),
      prints: audit(WIDENED),
      env: { TESTBUD_FAIL_ON_WIDEN: "false" },
    });
    assertGreen(r);
    assert.ok(r.comment.includes(WIDENED), r.comment);
  });

  it("is read from the verdict, not from text the audit quotes before it", () => {
    const quoted = `rule map\n  ${UNCHANGED}\n${UNCHANGED}\n\n`;
    const r = run({
      repo: checkout("full"),
      prints: quoted + audit(WIDENED),
      exits: 1,
    });
    assert.equal(r.status, 1);
    assert.ok(r.comment.includes(WIDENED), r.comment);
  });
});

/** Every reason the comparison may not have happened, and what the reader is told. */
const REASONS: readonly {
  readonly name: string;
  readonly make: () => Case;
  readonly why: RegExp;
}[] = [
  {
    name: "the payload has no base sha",
    make: () => ({
      repo: checkout("full"),
      payload: JSON.stringify({ pull_request: { number: 7 } }),
    }),
    why: /event payload/,
  },
  {
    name: "the base commit is not here and cannot be fetched",
    make: () => ({ repo: unreachable(checkout("shallow")) }),
    why: /fetch-depth: 0/,
  },
  {
    name: "the base commit is here and its files are not",
    make: () => {
      const repo = checkout("full");
      const pack = git(repo, "cat-file", "commit", base);
      const bare = unreachable(checkout("shallow"));
      // The commit object alone, without the tree it names.
      execFileSync(
        "git",
        ["hash-object", "-t", "commit", "-w", "--stdin", "--literally"],
        { cwd: bare, env: gitEnv, input: `${pack}\n`, stdio: "pipe" },
      );
      return { repo: bare };
    },
    why: /files of the PR base/,
  },
  {
    name: "the audit printed no verdict",
    make: () => ({ repo: checkout("full"), prints: "Plugin leaderboard\n" }),
    why: /exit 0/,
  },
  {
    name: "the audit stopped with an error",
    make: () => ({ repo: checkout("full"), prints: "✗ stopped\n", exits: 2 }),
    why: /exit 2/,
  },
  {
    name: "the audit failed beside an unchanged verdict",
    make: () => ({ repo: checkout("full"), exits: 2 }),
    why: /exit 2/,
  },
];

describe("action.yml capability gate: a comparison that did not happen", () => {
  for (const { name, make, why } of REASONS) {
    it(`fails with fail-on-widen when ${name}`, () => {
      const r = run(make());
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.output, /valid=false/);
      assert.match(NOT_EVALUATED.exec(r.comment)?.[1] ?? "", why);
      assert.match(r.stdout, /::error::Capability diff NOT evaluated: /);
    });

    it(`warns and passes without fail-on-widen when ${name}`, () => {
      const r = run({ ...make(), env: { TESTBUD_FAIL_ON_WIDEN: "false" } });
      assert.equal(r.status, 0, r.stdout);
      assert.match(r.output, /valid=true/);
      assert.match(NOT_EVALUATED.exec(r.comment)?.[1] ?? "", why);
      assert.match(r.stdout, /::warning::Capability diff NOT evaluated: /);
      assert.doesNotMatch(r.stdout, /::error::/);
    });
  }

  it("keeps the exit code and the name of a command that failed by itself", () => {
    const r = run({
      repo: checkout("full"),
      payload: JSON.stringify({ pull_request: { number: 7 } }),
      env: { STUB_MAIN_EXIT: "2" },
    });
    assert.equal(r.status, 2);
    assert.match(r.comment, /testbud lint` failed \(exit 2\)/);
    assert.match(r.comment, NOT_EVALUATED);
  });
});
