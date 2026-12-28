/**
 * Directory-scoped guidance for working in `.github/` (the workflows and the local actions).
 *
 * The full project rule set is the ROOT `CLAUDE.md` (compiled from `CLAUDE.md.spec.ts`). Claude
 * Code loads this one as directory memory whenever you work in `.github/`. Source of truth;
 * `.github/CLAUDE.md` is a compiled build artifact (`testbud compile`).
 */
import { instructionFile, guidance, file, prose } from "../src/core/spec.js";

export default instructionFile({
  sections: {
    scope: prose`Working in \`.github/\`? The root \`CLAUDE.md\` holds the full rule set, and ${file("docs/contributing/ci-speed.md")} the measured cost of each job. This file adds only the rules for workflows.`,
  },

  rules: {
    "no-new-job-without-a-reason": guidance(
      "Do not add a job when an existing one can do the work: extend it with a step, a `needs:` or a condition. A new job needs a reason an existing job cannot meet (another OS, other permissions, a measured wall-clock saving). Name that reason in the pull request and ask the maintainer before adding the job.",
    ),
  },
});
