/**
 * Dogfood: does testbud's own `audit-harness` skill fire when someone asks what is
 * wrong with their agent setup, and stay quiet otherwise? The `irrelevant` half
 * holds its near neighbours on purpose: other meanings of "audit" (dependencies,
 * security, accessibility) and the jobs of the sibling skills.
 *
 *   npx testbud eval examples/harness/dogfood/audit-harness.trigger.eval.ts
 *
 * Real model, real cost. Needs the `claude` CLI, model auth and a built dist/.
 */
import { defineEval, triggerRate } from "../../../dist/entries/eval.js";
import { fileURLToPath } from "node:url";

const pluginDir = fileURLToPath(new URL("../../../", import.meta.url));
const skill = "audit-harness";

export default defineEval({
  ...triggerRate({
    extensions: [{ kind: "plugin", dir: pluginDir }],
    skill,
    // SHOULD fire: requests to grade or review the agent setup.
    prompts: [
      "What's wrong with my CLAUDE.md and skills?",
      "Audit my Claude Code setup.",
      "Grade this repo's agent harness and tell me what to fix first.",
      "Review my skills, subagents and hooks for problems.",
      "Is my CLAUDE.md any good? Check that what it references is real.",
      "Run a testbud audit here and explain the result in plain words.",
      "Can any of my subagents leak data? Check the setup.",
      "I inherited this repo. Is its .claude folder in good shape?",
      "Check my AGENTS.md and skills before I share this plugin.",
      "Give me a health check of my agent configuration.",
    ],
    // should NOT fire: other audits, sibling skills' jobs, ordinary coding.
    irrelevant: [
      "Audit my npm dependencies for known vulnerabilities.",
      "Do a security review of the login endpoint.",
      "Audit the landing page for accessibility problems.",
      "Review the diff on this branch before I open a PR.",
      "Why did my commit-helper skill stop firing this week?",
      "Write a test that my PreToolUse hook blocks `git commit --no-verify`.",
      "Add a rule to our CLAUDE.md that output goes through logger.ts.",
      "Fix the ESLint errors in src/app.ts.",
      "Grade these student essays against the rubric in rubric.md.",
      "Check why the checkout test is flaky.",
    ],
  }),
  trials: 1,
  assert: (r) => [
    r.rate.atLeast(0.8, (v) => v.rate),
    r.falsePositiveRate.atMost(0.3, (v) => v.rate),
  ],
});
