# Security Policy

A plain `testbud audit` reads files and runs none of the repository's code. Other commands do run
code: `test` runs the hooks and scripts it tests, in a sandbox or not at all
([one exception](docs/safety.md#when-there-is-no-sandbox)), and `eval` lets a real model decide which
tools to call. Those two are where the interesting bugs live. [`docs/safety.md`](docs/safety.md) has
the full model.

## Reporting a vulnerability

**Please do not open a public issue for a security bug.**

Use GitHub's private reporting: **[Report a vulnerability](https://github.com/zernie/testbud/security/advisories/new)**
(Security → Advisories → Report a vulnerability). That opens a private thread with the maintainer.

Useful things to include, if you have them: the testbud version (`npx testbud --version`), your OS
and whether the sandbox works there (`sandbox-exec` on macOS, `bwrap` on Linux), a minimal repo or fixture that reproduces it, and what you
expected the boundary to do instead.

## Response

testbud is maintained by one person, so these are honest targets rather than a corporate SLA:

| Stage                                           | Target                                                  |
| ----------------------------------------------- | ------------------------------------------------------- |
| Acknowledge receipt                             | 5 business days                                         |
| Triage — confirmed, needs-info, or out of scope | 10 business days                                        |
| Fix for a confirmed high-impact issue           | best effort, with progress notes in the advisory thread |

The first two targets count from the day you send the report. If a
report goes quiet for more than two weeks, please ping the advisory thread — that's a dropped ball,
not a decision.

## In scope

The boundaries testbud actually claims. A break in any of these is a vulnerability:

- **Sandbox escape** — code under test reaching the host when confinement was reported as active
  (Seatbelt on macOS, `bwrap` on Linux), including egress that should have been denied.
- **Confinement misreported** — `sandboxAvailable()` reporting a capability the host cannot
  deliver, so a run claims a boundary that isn't there.
- **`interceptTools` bypass** — a model-driven tool call proceeding despite a matching deny rule,
  during an `eval`.
- **A compiled hook that fails open** — hook codegen emitting a guard that permits what its source
  spec denies. A guard that silently doesn't guard is the failure mode this project exists to find,
  so it counts double here.
- **Code execution from parsing alone** — a malicious `CLAUDE.md`, `AGENTS.md`, `SKILL.md`,
  subagent, plugin manifest, or MCP config causing execution during a plain `audit`,
  which runs none of the repository's code, or during `lint`, beyond what `lint` loads on purpose:
  the repository's linter configs, its installed linters and its `.spec.ts` files.
- **Secret disclosure** — credentials, tokens, or environment values leaking into report output,
  `--json`, or on-disk state under `.testbud/`.

## Out of scope

Not vulnerabilities in testbud. Reported in good faith, these get a pointer rather than a fix:

- **A low grade, or a finding you disagree with.** A false positive is a bug — file it as a normal
  issue. It is not a security bug.
- **A missed finding.** testbud's checks are deliberately precision-first and have false negatives;
  [`docs/what-testbud-catches.md`](docs/what-testbud-catches.md) describes what is and isn't
  covered. A gap in coverage is a feature request.
- **Vulnerabilities in the harness itself** — Claude Code, Codex, or another agent runtime. Report
  those to the vendor.
- **Vulnerabilities in a third-party plugin, skill, or MCP server that testbud audits.** Report to
  that project. If testbud _failed to warn_ about it, that's a coverage gap (above).
- **Vulnerabilities in linters testbud shells out to** (ESLint, Ruff, RuboCop, Clippy, …) or in npm
  dependencies with no testbud-specific exposure — report upstream.
- **Missing confinement on a platform where it is documented as unavailable** — Windows has no
  confinement backend, so `"auto"` and `"strict"` refuse there ([`docs/safety.md`](docs/safety.md#host-confinement-in-depth-whats-isolated-whats-recorded)).
  Untrusted runs are refused there rather than run unconfined, so the missing backend is documented behaviour, not a bypass. A case
  where testbud _claims_ confinement it doesn't have is in scope, above.

If you're unsure which side of the line something falls on, report it anyway and we'll sort it out.

## Disclosure

Coordinated. A fix ships in the next release, and the release notes name it. We may also publish
an advisory with the affected versions, but not for every fix. If you report a confirmed problem that
is in scope, **you'll be credited by name or handle in the release notes**. Tell us which you prefer,
or say if you'd rather stay anonymous.

Only the latest published version on npm is supported. If you're pinned to an older one, upgrade
before reporting — the bug may already be gone.
