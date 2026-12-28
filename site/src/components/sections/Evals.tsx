import { RunExample, type Run } from "@/components/RunExample";
import { Section, SectionLink } from "@/components/Section";
import skillEval from "@/snippets/skill.eval.ts?raw";
import repoRoot from "./__fixtures__/rule-repo-root.json";
import stayInFolder from "./__fixtures__/rule-stay-in-folder.json";
import lock from "./__fixtures__/tdd-skill-works.json";

const REPO = "https://github.com/zernie/testbud/blob/main";

const EVAL: Run = {
  code: skillEval,
  cmd: "npx testbud eval tdd.eval.ts",
  // Two lines of the CLI's own print, from the committed lock: the bill and
  // the delta of the one field the snippet scores.
  output: `${lock.usage.billLine}\n${lock.deltaLine}`,
};

interface Passes {
  readonly passed: number;
  readonly runs: number;
}

const count = ({ passed, runs }: Passes) =>
  `${String(passed)} of ${String(runs)}`;

/** One change to the setup: its count with it, the same share as a bar, and the count without it. */
function Result({
  kind,
  name,
  result,
}: {
  kind: string;
  name: string;
  result: { readonly with: Passes; readonly without: Passes };
}) {
  const share = (result.with.passed / result.with.runs) * 100;
  return (
    <div className="border-t border-black/10 py-5">
      <p className="text-sm text-muted-foreground">{kind}</p>
      <div className="mt-1 flex items-baseline justify-between gap-4">
        <span className="text-[17px] leading-snug">{name}</span>
        <span className="shrink-0 text-3xl font-bold tracking-tight tabular-nums text-blue-700 sm:text-4xl">
          {count(result.with)}
        </span>
      </div>
      <div aria-hidden className="mt-3 h-2 rounded-full bg-black/10">
        <div
          className="h-2 rounded-full bg-blue-700"
          style={{ width: `${String(share)}%` }}
        />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Without it: {count(result.without)}
      </p>
    </div>
  );
}

/** `#evals`: the real-model tier, a skill and two CLAUDE.md rules, each measured with and without it. */
export function Evals() {
  return (
    <Section
      id="evals"
      blue
      verb="eval"
      title="measures whether your setup works."
      lead="Run the same tasks on a real model with and without a skill, a CLAUDE.md rule or a hook, and count how often Claude does the right thing."
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 min-[1000px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] min-[1000px]:gap-16">
        <div className="min-w-0">
          <Result kind="TDD skill" name="Write the test first" result={lock} />
          <Result
            kind="CLAUDE.md rule"
            name="Stay in the package"
            result={stayInFolder}
          />
          <Result
            kind="CLAUDE.md rule"
            name="Run tests from the root"
            result={repoRoot}
          />
        </div>
        <div className="min-w-0">
          <p className="mb-3 text-sm text-muted-foreground">
            Example: the TDD skill from superpowers, {lock.usage.runs} runs
          </p>
          <RunExample run={EVAL} />
          <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
            <SectionLink href={`${REPO}/docs/evals.md#what-you-can-measure`}>
              What you can measure →
            </SectionLink>
            <SectionLink
              href={`${REPO}/examples/evals/tdd-skill-works.eval.ts`}
            >
              The full eval →
            </SectionLink>
          </div>
        </div>
      </div>
    </Section>
  );
}
