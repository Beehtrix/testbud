/**
 * `scripts/check.mjs` accounts for every job in EVERY workflow — covered, or
 * declared as NOT covered with the command that does run it (or why there is none).
 *
 * EVERY WORKFLOW, NOT ci.yml (2026-09-23). The Alpine cell moved to platform.yml;
 * a test reading one file would have stopped seeing it without a sound.
 *
 * WHY THIS EXISTS. check.mjs was written so nobody would run a remembered
 * subset of CI (its own header: three PRs went red from a five-command list).
 * It then covered ONE of the workflow's jobs while reading, from its name and
 * its `18/18 passed`, like all of them — and on 2026-09-03 that cost a cycle:
 * a green `check` was taken for a green CI and the push broke the `test` job.
 *
 * A list of what-we-do-not-cover is the same hand-maintained list check.mjs
 * exists to abolish, one level up, so it is not trusted either: a NEW job in
 * ci.yml fails HERE until someone either covers it or names it, rather than
 * becoming a seventh thing that runs only in CI.
 *
 * Both files are read as TEXT. Importing check.mjs would RUN it — the module
 * body is the check run — which is the same "an import is a run" trap the KB
 * records for eval files.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const checkSource = readFileSync(join(root, "scripts/check.mjs"), "utf8");

interface Workflow {
  readonly on?: { readonly pull_request?: { readonly types?: string[] } };
  readonly jobs?: Record<string, unknown>;
}

/** What the red-night invariants read of a job. */
interface PlatformJob {
  readonly if?: string;
  readonly permissions?: Readonly<Record<string, string>>;
  readonly steps?: ReadonlyArray<{ readonly uses?: string }>;
}

// Parsed with a YAML parser, not scanned by line — `on:` and `jobs:` are structure.
const WF_DIR = join(root, ".github", "workflows");
const workflows: Record<string, Workflow> = Object.fromEntries(
  readdirSync(WF_DIR)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => [f, load(readFileSync(join(WF_DIR, f), "utf8")) as Workflow]),
);

/** Every job name, across every workflow file. */
function allJobs(wfs: Record<string, Workflow>): string[] {
  return Object.values(wfs).flatMap((wf) => Object.keys(wf.jobs ?? {}));
}

/** The `pull_request.types` a workflow listens to (empty when absent). */
function prTypes(wf: Workflow | undefined): string[] {
  return wf?.on?.pull_request?.types ?? [];
}

/**
 * The trigger invariants of the platform scheme, as one pure function so a mutation can be run
 * against a modified copy of the parsed workflows. Returns the violated invariants.
 */
function triggerViolations(wfs: Record<string, Workflow>): string[] {
  const out: string[] = [];
  if (
    JSON.stringify(prTypes(wfs["platform.yml"])) !==
    JSON.stringify(["opened", "ready_for_review"])
  )
    out.push("platform.yml must run on exactly [opened, ready_for_review]");
  for (const [f, wf] of Object.entries(wfs))
    if (prTypes(wf).includes("labeled"))
      out.push(`${f} listens to \`labeled\``);
  if (!prTypes(wfs["ci.yml"]).includes("ready_for_review"))
    out.push("ci.yml must listen to ready_for_review");
  return out;
}

/** The two jobs `check` stands for (testbud#1572). Together they are `npm run check` minus the unit suite. */
const CHECK_PARTS = ["check-suite", "check-lint"] as const;

interface Job {
  readonly needs?: string | readonly string[];
  readonly if?: string;
  readonly steps?: ReadonlyArray<{
    readonly if?: string;
    readonly run?: string;
  }>;
}

const jobOf = (wf: Workflow | undefined, name: string): Job =>
  (wf?.jobs?.[name] ?? {}) as Job;

/** The shell commands of one job. */
const runsOf = (wf: Workflow | undefined, name: string): string[] =>
  (jobOf(wf, name).steps ?? []).flatMap((s) => (s.run ? [s.run] : []));

/**
 * Ways the required `check` could go green although a part did not pass, as a
 * pure function so each one is run against a broken copy of the workflow too.
 */
function checkSummaryHoles(wf: Workflow | undefined): string[] {
  const check = jobOf(wf, "check");
  const needs = [check.needs ?? []].flat();
  const failing = (check.steps ?? []).filter((s) =>
    /\bexit 1\b/.test(s.run ?? ""),
  );
  const conditions = failing.map((s) => s.if ?? "");
  return [
    ...CHECK_PARTS.filter((p) => !needs.includes(p)).map(
      (p) => `check does not wait for ${p}`,
    ),
    ...CHECK_PARTS.filter(
      (p) =>
        !conditions.some((c) => c.includes(`needs.${p}.result != 'success'`)),
    ).map((p) => `check does not fail when ${p} did not pass`),
    ...(conditions.some((c) => c.includes("&&"))
      ? ["check fails only when both parts fail"]
      : []),
    // Without it a failed part leaves `check` skipped, which a ruleset reads as a pass.
    ...(check.if?.includes("!cancelled()")
      ? []
      : ["check is skipped when a part fails"]),
    ...(runsOf(wf, "check-lint").includes("npm run lint")
      ? []
      : ["check-lint does not run ESLint"]),
  ];
}

/** The `job:` fields of CI_JOBS_NOT_COVERED, read from the source text. */
function declaredNotCovered(src: string): string[] {
  const block = /export const CI_JOBS_NOT_COVERED = \[([\s\S]*?)\n\];/.exec(
    src,
  );
  if (!block)
    throw new Error("check.mjs no longer declares CI_JOBS_NOT_COVERED");
  return [...block[1].matchAll(/\bjob:\s*"([^"]+)"/g)].map((m) => m[1]);
}

describe("check.mjs accounts for every CI job", () => {
  const jobs = allJobs(workflows);
  const notCovered = declaredNotCovered(checkSource);

  it("finds the jobs and the declaration (neither parse silently empty)", () => {
    expect(jobs.length).toBeGreaterThan(1);
    expect(notCovered.length).toBeGreaterThan(0);
    expect(jobs).toContain("check"); // the one job check.mjs DOES run
    expect(Object.keys(workflows)).toEqual(
      expect.arrayContaining(["ci.yml", "platform.yml"]),
    );
    expect(jobs).toContain("alpine"); // platform.yml's job — the name the ruleset requires
  });

  it("every job in every workflow is either part of `check` or declared not-covered", () => {
    const accounted = new Set(["check", ...CHECK_PARTS, ...notCovered]);
    expect(jobs.filter((j) => !accounted.has(j))).toEqual([]);
  });

  it("declares no job that no workflow has", () => {
    expect(notCovered.filter((j) => !jobs.includes(j))).toEqual([]);
  });

  it("every not-covered entry carries a cmd field and a reason", () => {
    // Split on OBJECT boundaries, not lines: prettier wraps each entry across
    // several lines, and a line-based scan silently checked nothing.
    const block = /export const CI_JOBS_NOT_COVERED = \[([\s\S]*?)\n\];/.exec(
      checkSource,
    )![1];
    const entries = block.split("},").filter((e) => e.includes("job:"));
    expect(entries).toHaveLength(notCovered.length);
    for (const entry of entries) {
      expect(entry, `entry needs a reason: ${entry}`).toMatch(/why:\s*"[^"]+"/);
      expect(entry, `entry needs a cmd field: ${entry}`).toMatch(/cmd:\s*"/);
    }
  });

  it("prints the gap — a green run cannot read as a green CI", () => {
    expect(checkSource).toMatch(/NOT covered here/);
  });

  it("prints no command that runs the destructive scenarios when pasted", () => {
    // `--list` prints the same not-covered footer a full run ends with, and
    // runs nothing.
    const printed = execFileSync(
      process.execPath,
      [join(root, "scripts/check.mjs"), "--list"],
      { encoding: "utf8" },
    );
    const scenarioLines = printed
      .split("\n")
      .filter((l) => l.includes("run-scenario.ts"));
    expect(scenarioLines.length).toBeGreaterThan(0);
    for (const line of scenarioLines) {
      // Guards: the flag that arms the "rm -rf /" hook is never handed out in
      // a line a developer or an agent may paste on a laptop…
      expect(line).not.toContain("--on-a-disposable-machine");
      // …and the line says where it runs instead.
      expect(line).toContain("CI only");
    }
  });
});

/** What `check.mjs --list` prints with the given extra flags; it runs nothing. */
function listed(...flags: string[]): string[] {
  return execFileSync(
    process.execPath,
    [join(root, "scripts/check.mjs"), "--list", ...flags],
    { encoding: "utf8" },
  ).split("\n");
}

// testbud#1322: `26/26 passed` and exit 0 sat on a head with 5 failing unit tests.
describe("the unit suite is in the local gate, and only once in CI", () => {
  it("a plain run includes a vitest stage and does not list `test` as a gap", () => {
    const lines = listed();
    // Guards: a local `npm run check` runs the unit suite, so a failing test fails it.
    expect(lines.some((l) => /^unit\s.*vitest run/.test(l))).toBe(true);
    expect(lines.some((l) => /^\s+test\s/.test(l))).toBe(false);
  });

  it("--skip-unit drops that stage and names `test` as a gap instead", () => {
    const lines = listed("--skip-unit");
    expect(lines.some((l) => /^unit\s/.test(l))).toBe(false);
    // Guards: skipping is never silent; the job that runs the suite is printed.
    expect(lines.some((l) => /^\s+test\s/.test(l))).toBe(true);
  });

  it("CI's check-suite job passes --skip-unit (its `test` job runs the suite)", () => {
    const runs = runsOf(workflows["ci.yml"], "check-suite").filter((r) =>
      r.includes("npm run check"),
    );
    expect(runs.length).toBeGreaterThan(0);
    // Guards: CI never runs the whole unit suite a second time inside `check`.
    for (const r of runs) expect(r).toContain("--skip-unit");
  });
});

// testbud#1572: ESLint runs in a job of its own, so the required `check` is a summary.
describe("the required `check` cannot pass without both of its parts", () => {
  /** ci.yml with one edit to its `check` job. */
  const withCheck = (edit: Partial<Job>): Workflow => ({
    ...workflows["ci.yml"],
    jobs: {
      ...workflows["ci.yml"]?.jobs,
      check: { ...jobOf(workflows["ci.yml"], "check"), ...edit },
    },
  });

  it("holds on the real workflow", () => {
    expect(checkSummaryHoles(workflows["ci.yml"])).toEqual([]);
  });

  it.each<[string, Partial<Job>]>([
    ["check does not wait for check-lint", { needs: ["check-suite"] }],
    [
      "check does not fail when check-lint did not pass",
      {
        steps: [
          { if: "${{ needs.check-suite.result != 'success' }}", run: "exit 1" },
        ],
      },
    ],
    [
      "check fails only when both parts fail",
      {
        steps: [
          {
            if: "${{ needs.check-suite.result != 'success' && needs.check-lint.result != 'success' }}",
            run: "exit 1",
          },
        ],
      },
    ],
    ["check is skipped when a part fails", { if: "true" }],
  ])("reports: %s", (hole, edit) => {
    expect(checkSummaryHoles(withCheck(edit))).toEqual([hole]);
  });

  it("the suite leaves out ESLint in CI only, and says so", () => {
    // Guards: a local `npm run check` still lints.
    expect(listed().some((l) => /^lint\s/.test(l))).toBe(true);
    expect(listed("--skip-lint").some((l) => /^lint\s/.test(l))).toBe(false);
    expect(checkSource).toContain("ESLint NOT run (--skip-lint)");
  });
});

// 🔴 THE PLATFORM TRIGGER: once per PR, never per push (see platform.yml's header). With
// `synchronize` the job runs on every push; with a label it re-fires on every push AND a foreign
// label can satisfy the required check by skipping; without `ready_for_review` in ci.yml, marking
// a draft ready runs nothing.
describe("platform trigger invariants", () => {
  it("hold on the real workflows", () => {
    expect(triggerViolations(workflows)).toEqual([]);
  });

  // Both halves of each invariant: the check must FAIL on the shape it forbids.
  it("fail when platform.yml also listens to synchronize", () => {
    const bad = structuredClone(workflows);
    bad["platform.yml"].on!.pull_request!.types!.push("synchronize");
    expect(triggerViolations(bad)).toContain(
      "platform.yml must run on exactly [opened, ready_for_review]",
    );
  });

  it("fail when any workflow listens to labeled", () => {
    const bad = structuredClone(workflows);
    bad["ci.yml"].on!.pull_request!.types!.push("labeled");
    expect(triggerViolations(bad)).toContain("ci.yml listens to `labeled`");
  });

  it("fail when ci.yml stops listening to ready_for_review", () => {
    const bad = structuredClone(workflows);
    const t = bad["ci.yml"].on!.pull_request!.types!;
    t.splice(t.indexOf("ready_for_review"), 1);
    expect(triggerViolations(bad)).toContain(
      "ci.yml must listen to ready_for_review",
    );
  });
});

// platform.yml's nightly run was red 17 nights in a row and nobody knew.
describe("a red night opens an issue, and only a night does", () => {
  const jobs = Object.entries(
    (workflows["platform.yml"]?.jobs ?? {}) as Record<string, PlatformJob>,
  );
  const writers = jobs.filter(([, j]) => j.permissions?.issues === "write");

  it("one job may write issues, and it runs on the schedule alone", () => {
    expect(writers.map(([name]) => name)).toEqual(["nightly-issue"]);
    // Guards: no code from a pull request ever runs with a token that writes issues.
    expect(writers[0]?.[1].if).toBe(
      "${{ !cancelled() && github.event_name == 'schedule' }}",
    );
  });

  it("every action that job uses is pinned to a commit", () => {
    const uses = (writers[0]?.[1].steps ?? []).flatMap((s) => s.uses ?? []);
    expect(uses.length).toBeGreaterThan(0);
    // Guards: a moved tag cannot put other code behind the write token.
    for (const u of uses) expect(u).toMatch(/@[0-9a-f]{40}$/);
  });
});
