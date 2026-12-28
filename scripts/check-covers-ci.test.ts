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
import { runInNewContext } from "node:vm";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const checkSource = readFileSync(join(root, "scripts/check.mjs"), "utf8");

interface Workflow {
  readonly on?: {
    readonly pull_request?: {
      readonly types?: string[];
      readonly branches?: string[];
    };
  };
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

/** Every push to a ready pull request starts both workflows; a label starts neither. */
const PR_TYPES = ["opened", "synchronize", "reopened", "ready_for_review"];

/**
 * The trigger invariants, as one pure function so a mutation can be run against a modified copy
 * of the parsed workflows. Returns the violated invariants.
 */
function triggerViolations(wfs: Record<string, Workflow>): string[] {
  return ["ci.yml", "platform.yml"].flatMap((f) => {
    const on = wfs[f]?.on?.pull_request;
    return [
      ...PR_TYPES.filter((t) => !on?.types?.includes(t)).map(
        (t) => `${f} must listen to ${t}`,
      ),
      ...(on?.types?.includes("labeled")
        ? [`${f} listens to \`labeled\``]
        : []),
      ...(JSON.stringify(on?.branches) === JSON.stringify(["main"])
        ? []
        : [`${f} must run for pull requests into main only`]),
    ];
  });
}

/** The two jobs that together are `npm run check` minus the unit suite (testbud#1572). */
const CHECK_PARTS = ["check-suite", "check-lint"] as const;

interface Job {
  readonly name?: string;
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

/** What `needs` holds for one job. A filter that gave no answer has no output. */
interface Need {
  readonly result: "success" | "failure" | "cancelled" | "skipped";
  readonly outputs?: Readonly<Record<string, string>>;
}
type Needs = Readonly<Record<string, Need>>;

/** A gate: the job that must not go green while a required job did not run. */
interface Gate {
  readonly job: string;
  readonly filter: string;
  /** Each job it answers for, with the filter outputs that must ALL say 'false' for it to skip. */
  readonly jobs: Readonly<Record<string, readonly string[]>>;
}

const GATES: Readonly<Record<string, Gate>> = {
  "ci.yml": {
    job: "check",
    filter: "changes",
    jobs: {
      "check-suite": [],
      "check-lint": [],
      test: ["root"],
      e2e: ["root"],
      harness: ["root"],
      container: ["root"],
      site: ["site"],
    },
  },
  "platform.yml": {
    job: "alpine",
    filter: "platform-changes",
    jobs: {
      "macos-unit": ["mac", "mac-docs"],
      "macos-harness": ["mac", "mac-docs"],
      "macos-quickstart": ["mac", "mac-docs"],
    },
  },
};

/** Whether a gate's `exit 1` step runs: its `if:` with every `needs.…` replaced by its value. */
function gateFails(
  wf: Workflow | undefined,
  gate: Gate,
  needs: Needs,
): boolean {
  const steps = jobOf(wf, gate.job).steps ?? [];
  return steps
    .filter((s) => /\bexit 1\b/.test(s.run ?? ""))
    .some((s) => {
      const js = (s.if ?? "true")
        .replace(/^\$\{\{|\}\}$/g, "")
        .replace(
          /needs\.([\w-]+)\.(result|outputs\.([\w-]+))/g,
          (_, job, _f, out) =>
            // GitHub reads a job that is not in `needs:`, and an output nobody set, as ''.
            JSON.stringify(
              (out ? needs[job]?.outputs?.[out] : needs[job]?.result) ?? "",
            ),
        );
      return runInNewContext(js) as boolean;
    });
}

/** Every state one gate can meet: the filter's answer, and one job that ended in any way. */
function gateStates(gate: Gate): Array<{ needs: Needs; mayPass: boolean }> {
  const outputs = [...new Set(Object.values(gate.jobs).flat())];
  const answers = outputs.reduce<Array<Record<string, string>>>(
    (all, o) =>
      all.flatMap((a) => [
        { ...a, [o]: "true" },
        { ...a, [o]: "false" },
      ]),
    [{}],
  );
  const filters: Need[] = [
    ...answers.map((a): Need => ({ result: "success", outputs: a })),
    { result: "success" },
    { result: "failure" },
    { result: "cancelled" },
    { result: "skipped" },
  ];
  return filters.flatMap((filter) => {
    const due = (job: string): boolean =>
      gate.jobs[job].length === 0 ||
      filter.result !== "success" ||
      gate.jobs[job].some((o) => filter.outputs?.[o] !== "false");
    const base = Object.fromEntries(
      Object.keys(gate.jobs).map((j): [string, Need] => [
        j,
        { result: due(j) ? "success" : "skipped" },
      ]),
    );
    return [
      { needs: { ...base, [gate.filter]: filter }, mayPass: true },
      ...Object.keys(gate.jobs)
        .filter(due)
        .flatMap((j) =>
          (["failure", "cancelled", "skipped"] as const).map((result) => ({
            needs: { ...base, [gate.filter]: filter, [j]: { result } },
            mayPass: false,
          })),
        ),
    ];
  });
}

/**
 * Ways a workflow's gate could go green although a required job did not run, as a pure function so
 * each one is run against a broken copy of the workflow too.
 */
function gateHoles(wf: Workflow | undefined, gate: Gate): string[] {
  const { job } = gate;
  const it = jobOf(wf, job);
  const waits = new Set([it.needs ?? []].flat());
  const wrong = gateStates(gate).filter(
    ({ needs, mayPass }) =>
      gateFails(
        wf,
        gate,
        Object.fromEntries(Object.entries(needs).filter(([n]) => waits.has(n))),
      ) === mayPass,
  );
  return [
    ...(it.name ===
    `\${{ github.event.pull_request.draft && '${job} (not run on a draft)' || '${job}' }}`
      ? []
      : [`${job} carries its required name on a draft`]),
    // Without it a failed job leaves the gate skipped, which a ruleset reads as a pass.
    ...(it.if?.includes("!cancelled()")
      ? []
      : [`${job} is skipped when a job fails`]),
    ...(wrong.some((w) => !w.mayPass)
      ? [`${job} passes while a job did not`]
      : []),
    ...(wrong.some((w) => w.mayPass)
      ? [`${job} blocks a pull request whose jobs passed`]
      : []),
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

// testbud#1554: a skipped required job counts as passed, so one job per workflow says it all ran.
describe("a gate cannot pass while a required job did not run", () => {
  it.each(Object.entries(GATES))("holds on the real %s", (file, gate) => {
    expect(gateHoles(workflows[file], gate)).toEqual([]);
  });

  /** One workflow with one edit to its gate job. */
  const broken = (
    file: string,
    gate: Gate,
    edit: (job: Job) => Job,
  ): Workflow => ({
    ...workflows[file],
    jobs: {
      ...workflows[file]?.jobs,
      [gate.job]: edit(jobOf(workflows[file], gate.job)),
    },
  });
  /** The same edit to the condition of every step. */
  const steps = (job: Job, edit: (cond: string) => string): Job => ({
    ...job,
    steps: job.steps?.map((s) => (s.if ? { ...s, if: edit(s.if) } : s)),
  });

  describe.each(Object.entries(GATES))("on a broken %s", (file, gate) => {
    const passes = `${gate.job} passes while a job did not`;
    const blocks = `${gate.job} blocks a pull request whose jobs passed`;
    it.each<[string, string[], (job: Job) => Job]>([
      [
        "a draft carries the required name",
        [`${gate.job} carries its required name on a draft`],
        (j) => ({ ...j, name: gate.job }),
      ],
      [
        "a failed job skips the gate",
        [`${gate.job} is skipped when a job fails`],
        (j) => ({ ...j, if: "true" }),
      ],
      ["no step judges the jobs", [passes], (j) => ({ ...j, steps: [] })],
      [
        // Also true when the filter failed and said nothing.
        "a skip is allowed unless the filter said 'true'",
        [passes],
        (j) => steps(j, (c) => c.replaceAll("== 'false'", "!= 'true'")),
      ],
      [
        "one passed job is enough",
        [passes],
        (j) =>
          steps(j, (c) =>
            c.replaceAll("== 'success' && needs", "== 'success' || needs"),
          ),
      ],
      [
        "a skip the filter asked for blocks",
        [blocks],
        (j) => steps(j, (c) => c.replaceAll("== 'false'", "== 'never'")),
      ],
      [
        "it does not wait for the filter",
        [blocks],
        (j) => ({
          ...j,
          needs: [j.needs ?? []].flat().filter((n) => n !== gate.filter),
        }),
      ],
    ])("reports: %s", (_what, holes, edit) => {
      expect(gateHoles(broken(file, gate, edit), gate)).toEqual(holes);
    });
  });

  it("CI lints in a job of its own (testbud#1572)", () => {
    expect(runsOf(workflows["ci.yml"], "check-lint")).toContain("npm run lint");
  });

  it("the suite leaves out ESLint in CI only, and says so", () => {
    // Guards: a local `npm run check` still lints.
    expect(listed().some((l) => /^lint\s/.test(l))).toBe(true);
    expect(listed("--skip-lint").some((l) => /^lint\s/.test(l))).toBe(false);
    expect(checkSource).toContain("ESLint NOT run (--skip-lint)");
  });
});

// Without `synchronize` a push leaves its head without the required checks (testbud#1554); without
// `ready_for_review`, marking a draft ready runs nothing.
describe("trigger invariants", () => {
  it("hold on the real workflows", () => {
    expect(triggerViolations(workflows)).toEqual([]);
  });

  // Both halves of each invariant: the check must FAIL on the shape it forbids.
  it.each(
    ["ci.yml", "platform.yml"].flatMap((f) => PR_TYPES.map((t) => [f, t])),
  )("fail when %s stops listening to %s", (file, type) => {
    const bad = structuredClone(workflows);
    const types = bad[file].on!.pull_request!.types!;
    types.splice(types.indexOf(type), 1);
    expect(triggerViolations(bad)).toEqual([`${file} must listen to ${type}`]);
  });

  it("fail when a workflow listens to labeled", () => {
    const bad = structuredClone(workflows);
    bad["ci.yml"].on!.pull_request!.types!.push("labeled");
    expect(triggerViolations(bad)).toEqual(["ci.yml listens to `labeled`"]);
  });

  it("fail when platform.yml runs for any base branch", () => {
    const bad = structuredClone(workflows);
    bad["platform.yml"].on!.pull_request!.branches!.push("other");
    expect(triggerViolations(bad)).toEqual([
      "platform.yml must run for pull requests into main only",
    ]);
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
