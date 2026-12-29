/**
 * What a priced rule finds, what it costs, and what turning it off does, for
 * every price and every agent the commands support (testbud#1658). `lint` and
 * `audit` read one answer: the finding, its file, its points and its switch.
 *
 * The problems are the ones `./planted-problems.test.ts` plants, one per price:
 * a price without a plant does not compile. Which agent has which problem, and
 * the written reason where it has none, is that file's grid. An agent that is
 * charged nothing for a plant has nothing to switch off, so its three
 * repositories must all score 100.
 */
import { describe, expect, it } from "vitest";
import * as Schema from "effect/Schema";
import { keys, unique } from "remeda";

import type { HarnessAdapter } from "./core/adapter.js";
import { cleanupTmpDir } from "./core/test-utils.js";
import { runCliInProcess, type CliResult } from "./host/cli-in-process.io.js";
import { PRICES, type PriceId } from "./rules/prices.js";
import { CONFIDENT_BREAKAGE_CAP } from "./score-core.js";
import { reportDeductions } from "./testing/graded.test-support.js";
import { sharedSuite } from "./testing/harnesses.test-support.js";
import {
  healthyRepo,
  PLANTS,
} from "./testing/planted-problems.test-support.js";
import {
  readBy,
  repoOnDisk,
  scanUnder,
} from "./testing/shared-repo.test-support.js";

const Audited = Schema.fromJsonString(
  Schema.Struct({
    score: Schema.Struct({ overall: Schema.NullOr(Schema.Number) }),
    notCounted: Schema.optional(
      Schema.Array(Schema.Struct({ rule: Schema.String, how: Schema.String })),
    ),
  }),
);
const Linted = Schema.fromJsonString(
  Schema.Struct({
    findings: Schema.Array(
      Schema.Struct({ rule: Schema.String, message: Schema.String }),
    ),
  }),
);
const parseAudited = Schema.decodeUnknownSync(Audited);
const parseLinted = Schema.decodeUnknownSync(Linted);

/** The one row a plant is charged, or nothing. */
interface Charged {
  readonly price: PriceId;
  readonly rules: readonly string[];
  readonly paths: readonly string[];
}

const isPrice = (id: string): id is PriceId => id in PRICES;

/** The repository with one problem in it, and what the scan is charged for. */
function plantedFor(adapter: HarnessAdapter, row: PriceId) {
  const files = { ...healthyRepo(adapter), ...PLANTS[row](adapter) };
  const dir = repoOnDisk({ files });
  try {
    const rows = reportDeductions(scanUnder(dir, [readBy(adapter)]));
    const charged = rows.flatMap(({ id, found }): readonly Charged[] =>
      isPrice(id)
        ? [
            {
              price: id,
              rules: unique(found.map((f) => f.rule)),
              paths: unique(found.map((f) => f.finding.path)),
            },
          ]
        : [],
    );
    return { files, charged };
  } finally {
    cleanupTmpDir(dir);
  }
}

/** A `.testbudrc.json` part: every rule in `rules` off, everywhere or at `paths`. */
const SWITCHES = {
  on: () => ({}),
  off: ({ rules }: Charged) => ({ rules: offFor(rules) }),
  overridden: ({ rules, paths }: Charged) => ({
    overrides: [
      { files: paths.flatMap((p) => [p, `${p}/**`]), rules: offFor(rules) },
    ],
  }),
} as const;

const offFor = (rules: readonly string[]) =>
  Object.fromEntries(rules.map((rule) => [rule, "off"]));

type State = keyof typeof SWITCHES;

/** What the two commands answer for a repository. */
interface Answer {
  readonly score: number | null;
  readonly notCounted: readonly string[];
  readonly linted: readonly {
    readonly rule: string;
    readonly message: string;
  }[];
}

const stdoutOf = ({ stdout, stderr, exitCode }: CliResult): string => {
  if (stdout === "") throw new Error(`exit ${String(exitCode)}: ${stderr}`);
  return stdout;
};

async function answer(files: Readonly<Record<string, string>>, config: object) {
  const cwd = repoOnDisk({
    files: { ...files, ".testbudrc.json": JSON.stringify(config) },
  });
  try {
    const audit = parseAudited(
      stdoutOf(await runCliInProcess(["audit", "--json"], { cwd })),
    );
    const lint = parseLinted(
      stdoutOf(await runCliInProcess(["lint", "--json"], { cwd })),
    );
    return {
      score: audit.score.overall,
      notCounted: (audit.notCounted ?? []).map((n) => `${n.rule} ${n.how}`),
      linted: lint.findings,
    };
  } finally {
    cleanupTmpDir(cwd);
  }
}

/** The grade after one mistake of `price`. */
const gradeAfter = (price: PriceId): number => {
  const { points, caps } = PRICES[price];
  return Math.min(100 - points, caps ? CONFIDENT_BREAKAGE_CAP : 100);
};

sharedSuite("a priced rule, switched", (adapter) => {
  describe.each(keys(PRICES))("%s", (row) => {
    const { files, charged } = plantedFor(adapter, row);
    const one = charged.at(0);
    const ask = (state: State): Promise<Answer> =>
      answer(files, {
        harnesses: { [adapter.name]: {} },
        ...(one === undefined ? {} : SWITCHES[state](one)),
      });
    /** The lines `lint` prints for the rule, and those of them at its file. */
    const lines = ({ linted }: Answer): readonly string[] =>
      linted
        .filter(({ rule }) => one?.rules.includes(rule))
        .map(({ message }) => message);
    const atFile = (answered: Answer): readonly string[] =>
      lines(answered).filter((l) => one?.paths.some((p) => l.includes(p)));

    it("costs its points once, and lint names its file", async () => {
      const on = await ask("on");
      expect(on.score).toBe(one === undefined ? 100 : gradeAfter(one.price));
      expect(atFile(on)).toHaveLength(charged.length);
      expect(on.notCounted).toEqual([]);
    });

    // Guards: a point nobody can turn off, and an off rule nobody is told about.
    it.each(["off", "overridden"] as const)(
      "costs nothing %s, lint is silent, and the audit names it",
      async (state) => {
        const without = await ask(state);
        expect(without.score).toBe(100);
        // An override is for its folder: the rule still speaks for the others.
        const said = state === "off" ? lines : atFile;
        expect(said(without)).toEqual([]);
        expect(without.notCounted).toEqual(
          (one?.rules ?? []).map((rule) => `${rule} ${state}`),
        );
      },
    );
  });
});
