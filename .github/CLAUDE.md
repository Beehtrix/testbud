<!-- testbud:sha256:aaa912945cbbb00f compiled from .github/CLAUDE.md.spec.ts -->

# CLAUDE.md

## Scope

Working in `.github/`? The root `CLAUDE.md` holds the full rule set, and `docs/contributing/ci-speed.md` the measured cost of each job. This file adds only the rules for workflows.

## Rules

### No New Job Without A Reason

**Guidance only** — Do not add a job when an existing one can do the work: extend it with a step, a `needs:` or a condition. A new job needs a reason an existing job cannot meet (another OS, other permissions, a measured wall-clock saving). Name that reason in the pull request and ask the maintainer before adding the job.
