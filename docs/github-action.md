# GitHub Action

Run testbud in CI. The README has the pitch. This is the full Action reference.
For the CLI the Action wraps, see the [CLI reference](cli.md).

The Action is a **composite action over the published `npx testbud` CLI**, it
runs the exact artifact you'd run locally, so there's no separate bundle to drift.
Every input maps to a real CLI flag.

**What runs where:** CI runs `lint` and `test`. `audit` is your local report, and evals run on your machine with your own model login. CI only checks their committed results ([`eval-check`](#check-eval-results-arent-stale-no-model), no model, no login).

## Quick start

```yaml
name: testbud
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read # all the Action needs; it only reads files and emits annotations

jobs:
  testbud:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22" # testbud needs Node 22.12 or later
      - uses: zernie/testbud@v1 # runs `lint` by default
```

Commit a `.testbudrc.json` that names your agents, or `lint` exits `2` and prints
the line to add (`npx testbud init` writes it; the [`harness`](#inputs) input does
the same for the Action):

```json
{ "harnesses": { "claude-code": {} } }
```

That's the whole thing, `lint` verifies that every linter rule, file path,
script, and symbol your `CLAUDE.md` / `AGENTS.md` cites is real and enabled, checks
the integrity hashes, and reports coverage. Failures appear inline as GitHub
annotations and fail the job. A rule the run could not check (its linter is not
installed, say) prints `?` and does not fail it ([mark-refs](rules/mark-refs.md)).

## Compile specs in CI

```yaml
- uses: zernie/testbud@v1
  with:
    command: compile # spec.ts → markdown; fails if a reference is stale
    paths: CLAUDE.md.spec.ts # optional; auto-discovers when omitted
```

## Run the harness tests

```yaml
on:
  pull_request:
  push:
    branches: [main]

jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: npm # caches the `npm ci` the Action runs
      - uses: zernie/testbud@v1
        with:
          command: test # → `testbud test`, after `npm ci`
          changed-only: "true" # pull_request: only what the PR reaches; push: everything
          min: "40" # fail if fewer than 40 harness files ran (default: 1)
          no-skip: "true" # fail if any file reports SKIPPED
```

Harness files import the library and your repo's own packages, so `command: test` runs `npm ci`
first when there is a `package-lock.json` and no `node_modules`. An install step of your own before
the Action wins (it finds `node_modules` and installs nothing). Set `install: "false"` to skip it.
With pnpm or Yarn, install in a step before the Action. Because the install comes first, the default
`version` then runs the testbud your `package.json` declares, the same copy your harness files import.

Harness files drive the real `claude` binary against a scripted model (no API key), and a file
without it skips. So `command: test` installs the CLI (`npm install -g @anthropic-ai/claude-code`)
when the runner has none on `PATH` or in `node_modules/.bin`. Set `install-claude: "false"` to skip
that. And because a run in which every file skipped tested nothing, `test` fails unless at least one
file **ran**: `min` defaults to `1` for `test`, a declared skip does not count toward it, and
`min: "0"` turns the floor off.

**`changed-only`** maps to a bare [`testbud test --changed`](cli.md#running-only-what-a-change-reaches---changed):
on `pull_request` events the CLI diffs against the PR's base (fetching it into the shallow
checkout, so no `fetch-depth: 0`), and on any other event every file runs, the push to your
default branch stays the full sweep. Each selected file is listed with its reason. A pull request
that reaches none says `0 of N test file(s) selected` rather than passing silently.

**`min`** is a floor on the files that **ran**, a file that declared a skip or never loaded did not.
Discovery is checked against it **before** `changed-only` narrows the set, so a glob that broke
still fails on every pull request.

## Check eval results aren't stale (no model)

This job runs `testbud eval --check`, which verifies the committed eval results against the current inputs with no model call: [how the lock works](eval-lock.md). It **fails** until you commit your first lock (`testbud eval --update`), because a pass would mean nothing was checked. Set `min: "0"` to stay green until the first eval file exists (the job `testbud init` scaffolds is a plain `npx testbud eval --check --min=0` step for the same reason).

```yaml
- uses: zernie/testbud@v1
  with:
    command: eval-check # → `testbud eval --check`; no API key, no subscription
```

## Inputs

| Input               | Default        | Description                                                                                                                                                                                                                                       |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command`           | `lint`         | `lint` (verify references + integrity + coverage), `compile` (specs → markdown), `test` (run the harness files; [above](#run-the-harness-tests)), or `eval-check` (verify committed eval locks vs current inputs, the staleness gate, no model).  |
| `paths`             | _(auto)_       | Comma/space-separated paths or globs, `.md` for `lint`, `.spec.ts` for `compile`, harness files for `test`. Auto-discovers.                                                                                                                       |
| `harness`           | _(repo)_       | The agent the repo targets (maps to `--harness=`). `lint` needs it unless `.testbudrc.json` has a `harnesses` key.                                                                                                                                |
| `changed-only`      | `false`        | `test`: run only what the change reaches (maps to a bare `--changed`): the PR's base on `pull_request`, every file on any other event.                                                                                                            |
| `min`               | `1` for `test` | `test`, `eval-check`: fail unless at least this many files ran (maps to `--min=`). A declared skip does not count. Checked against discovery before `changed-only` narrows. `0` turns the `test` floor off. `eval-check` has no floor by default. |
| `no-skip`           | `false`        | `test`, `eval-check`: fail when a file reports itself SKIPPED (maps to `--no-skip`).                                                                                                                                                              |
| `install`           | `true`         | `test`: run `npm ci` first when `package-lock.json` exists and `node_modules` does not.                                                                                                                                                           |
| `install-claude`    | `true`         | `test`: install the `claude` CLI when the runner has none on `PATH` or in `node_modules/.bin`. Harness files skip without it.                                                                                                                     |
| `version`           | _(repo)_       | npm version of `testbud` to run (`34`, `34.1.2`, `latest`). Empty (the default) runs the version **your `package.json` declares**, see [Versioning](#versioning). `local` runs a checked-out build.                                               |
| `max-rules`         | _(unset)_      | Cap rules per spec (maps to `--max-rules`).                                                                                                                                                                                                       |
| `catalog-only`      | `false`        | Only check that linter rules exist. Skip config-enabled checks (maps to `--catalog-only`).                                                                                                                                                        |
| `preset`            | _(none)_       | Add a preset for this run, on top of your `.testbudrc.json` (maps to `--preset=`. `lint` only). `experimental` runs the [experimental rules](configuration.md#experimental-rules) at `warn`, so they report and never fail the run.               |
| `working-directory` | `.`            | Directory to run testbud in.                                                                                                                                                                                                                      |
| `comment`           | `true`         | On `pull_request` events, post/update a sticky PR comment with the result.                                                                                                                                                                        |
| `capability-diff`   | `false`        | On `pull_request` events, diff the agent's capability surface (subagents' tool/effect blast radius) vs the PR base and fold it into the sticky comment ([below](#capability-diff-in-prs), maps to `--capability-diff`).                           |
| `audit-summary`     | `true`         | Add the audit grade to the job summary and the sticky comment ([below](#audit-grade-in-prs)). On `pull_request`, with each ring's change vs the PR base. Never changes the job's result.                                                          |
| `fail-on-widen`     | `false`        | Fail the run when the PR **widens** the blast radius, or [could not be compared](#when-the-comparison-cannot-run) (maps to `--fail-on-widen`). Turns `capability-diff` on by itself.                                                              |
| `github-token`      | _(auto)_       | Token for the PR comment. Defaults to the workflow token (`${{ github.token }}`).                                                                                                                                                                 |

## Output channels

Beyond the `valid` step output, the Action reports **three** ways:

1. **Inline annotations**, failures appear on the diff (`::error`).
2. **Job summary**, a markdown result block on the run page (`$GITHUB_STEP_SUMMARY`), with the [audit grade](#audit-grade-in-prs).
3. **Sticky PR comment**, on `pull_request` events, one comment that is _updated in place_ each run (found by a hidden marker, never duplicated). Requires `pull-requests: write`. Set `comment: false` to disable.

Give the write permission to this job only, as `testbud init` does, so a job that installs packages or runs your tests never holds it:

```yaml
permissions:
  contents: read
  pull-requests: write # in the job that runs the Action, for the sticky PR comment

# ...
- id: testbud
  uses: zernie/testbud@v1
- run: echo "passed=${{ steps.testbud.outputs.valid }}"
```

The `valid` output is `'true'` if testbud passed (exit 0), `'false'` otherwise.
The job fails on the CLI's non-zero exit. The codes are in [the CLI reference](cli.md#exit-codes) (`warn` findings exit `0`).
On a fork PR (read-only token) the comment step degrades to a warning, the job still passes/fails on the result.

## Capability diff in PRs

Set `capability-diff: true` to answer one question on every PR: **did this change widen what your agents can do?** The Action materializes the PR base, computes the [capability diff](cli.md#capability-diff-audit-after---capability-diffbefore) (new side-effecting/unknown tools, a loosened purity floor), and folds a short section into the same sticky comment, only when something actually changed. It's informational by default. Set `fail-on-widen: true` to block a PR that grows the blast radius. It turns the comparison on by itself.

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0 # the PR base commit comes with the checkout
- uses: zernie/testbud@v1
  with:
    capability-diff: "true"
    # fail-on-widen: "true"   # optional gate
```

A shallow checkout (the default) doesn't carry the PR base commit. The Action then fetches it from `origin`, which needs the checkout's credentials. `fetch-depth: 0` avoids that second fetch.

### When the comparison cannot run

The gate compares on `pull_request` only, and it never passes a pull request it did not compare:

| what happened                                    | with `fail-on-widen`                          | with `capability-diff` only |
| ------------------------------------------------ | --------------------------------------------- | --------------------------- |
| compared, not widened                            | passes                                        | passes                      |
| compared, widened                                | **fails**                                     | passes, shows the diff      |
| a pull request that could not be compared        | **fails**                                     | passes with a warning       |
| `push`, `schedule` or another event with no base | passes with a notice                          | passes                      |
| `pull_request_target`                            | passes with a warning: this event isn't gated | passes                      |

For a pull request that could not be compared, the comment and the log say
`Capability diff NOT evaluated:` and the reason:

- **The event payload has no base commit.** Something replaced the payload GitHub wrote.
- **The base commit is not in the checkout and could not be fetched**, or its files could not be read. Set `fetch-depth: 0` on `actions/checkout`.
- **`audit --capability-diff` gave no result.** The audit's own output is in the job log. Two known causes: no agent found in the folder (set [`harness`](#inputs)), and a folder that holds a marketplace of several plugins (point `working-directory` at one plugin).

## Audit grade in PRs

On by default (`audit-summary: true`): the job summary and the sticky comment
get a short audit section from [`audit --format=md`](cli.md#the-pr-comment-summary-audit---formatmd):
the A-F grade and score, a badge per printed ring (Integrity, Safety, and a grey
Tests & evals badge that doesn't change your grade), the top three fixes, the rest in a collapsed
list. On a `pull_request` the Action adds `--compare`, and the CLI picks the PR
base, fetches it if the checkout lacks it, audits it under its own config and
shows each ring's change on its badge:

```markdown
### testbud audit: **B** · 82/100 (base B → B, 81 → 82 ▲)

`= 100 − 18 Safety`

![Integrity: 100](https://img.shields.io/badge/Integrity-100-brightgreen) ![Safety: 81 → 82 ▲](https://img.shields.io/badge/Safety-81%20%E2%86%92%2082%20%E2%96%B2-green)

![Tests & evals (doesn't change your grade): Tested 40 → 37 ▼ · Evaluated not measured](https://img.shields.io/badge/Tests%20%26%20evals%20%28doesn't%20change%20your%20grade%29-Tested%2040%20%E2%86%92%2037%20%E2%96%BC%20%C2%B7%20Evaluated%20not%20measured-lightgrey)
```

Integrity groups the Truthfulness, Structure and Triggering rings; its number is
100 minus what the three cost together, so the badges add up to the grade.

It is the **headless** audit, and says so: the checks that need your consent
(starting live MCP servers, measuring skill trigger rate, loading your ESLint
config) do not run in CI, so a local `npx testbud audit` can show more. When the
base cannot be read, the section shows the current grade and says why.

It **never changes the job's result**. An audit that errors, or an older testbud
whose `audit --format=md` predates the section, leaves a one-line note instead. Turn it
off with `audit-summary: "false"`.

## Versioning

**The Action tag and the npm version are two separate version lines.** The Action
is a thin composite that runs the published `npx testbud@<version>` CLI, so:

- **Action ref** (`uses: zernie/testbud@v1`), pin the **floating major tag**
  `@v1`. `1` is the major of the _wrapper's own interface_, its inputs and
  outputs, which has only ever grown, so it is still 1 while the npm package is
  on a far higher number. The release pipeline re-points `v1` at each new
  release, so you get wrapper fixes automatically. For byte-for-byte
  reproducibility pin a full release tag (e.g. `@v26.0.1`) or a commit SHA.
  `@main` tracks unreleased `HEAD`. Do **not** pin one of the bare `v2`…`v26`
  tags: a bug in the release pipeline (fixed 2026-09-07) derived those from the
  package version, and they are now frozen where they stopped.
- **CLI version** (`version:` input), selects which published `testbud` npm
  release the Action runs. **Leave it out** and the Action runs the testbud your
  repo already declares, so CI and a local `npx testbud` run the same version:

  | your repo                                           | the Action runs                     |
  | --------------------------------------------------- | ----------------------------------- |
  | has testbud installed (`node_modules/.bin/testbud`) | that copy (`npx --no-install`)      |
  | declares it, and `package-lock.json` records it     | the locked version                  |
  | declares it, no npm lockfile entry                  | the declared range (e.g. `^34.1.0`) |
  | does not declare testbud                            | `latest`                            |

  A `package.json` that is not valid JSON stops the run, because the version it
  declares is unknown. The log line says which of these it used. Set `version:` to override it: a
  major (`'34'`), an exact release (`'34.1.2'`) or `latest`.

So `uses: zernie/testbud@v1` with no `version:` runs the testbud your repo
declares. The wrapper itself still moves with `v1`: pin it to a commit if it must
not. When testbud is not installed first, npx fetches it and resolves its
dependencies fresh, without your lockfile. The `@v1` does **not** mean
"testbud 1.x". To run a different CLI than your repo declares:

```yaml
- uses: zernie/testbud@v1
  with:
    version: "latest" # ignore package.json
```

### What `init` writes

`npx testbud init` pins the workflow to the release that wrote it:

- **The Action** is a commit SHA, with the version in a comment beside it.
- **Your repo declares testbud:** the lint job first installs from your lockfile
  (`npm ci`, or the frozen install of pnpm, Yarn or Bun), without install scripts.
  The Action then runs that copy, so there is no `version:`.
- **It does not:** the step also gets the exact `version:`. A tool that bumps the
  commit can leave that line behind, so change the two together.

```yaml
- uses: zernie/testbud@<commit> # v<version>
  with:
    version: "<version>" # the testbud that runs; change it together with the commit above
```

To verify generated types are fresh in CI:

```yaml
- run: npx testbud generate types --check
```

## See also

- [CLI reference](cli.md), the commands the Action wraps.
- [Linting your instruction files](lint.md), what `lint` checks.
