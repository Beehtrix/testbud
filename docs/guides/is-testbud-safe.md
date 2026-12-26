---
title: "Is testbud safe to run? What it reads, runs and sends"
description: "What each testbud command reads, runs, writes and sends, how to run it on a repository you do not trust, and how to check it yourself in a minute."
---

# Is testbud safe to run?

On your own repository, yes: `npx testbud audit` reads your files, runs none of your repository's code, and sends nothing anywhere. The other commands run more, each for a reason, and this page lists what.

On a repository you do not trust, run it [from outside that repository](#what-about-a-repository-i-do-not-trust).

## What does each command do?

| Command        | Runs                                                                                                                              | Writes in your repository              | Sends                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------- |
| `audit --json` | none of your code                                                                                                                 | nothing                                | nothing                                                  |
| `audit`        | none of your code; asks your own `git`, `npm` and `claude` where things are. At a terminal it asks before it starts anything else | a report, in `.testbud/`               | nothing, unless you say yes to a check that runs a model |
| `lint`         | your linter configs, installed linters and `.spec.ts` files, like your own lint script                                            | nothing                                | nothing of its own                                       |
| `test`         | your hooks and scripts, in a sandbox; without one it refuses                                                                      | what a test you wrote is allowed to    | nothing                                                  |
| `init`         | your package manager, to add testbud                                                                                              | the files `init --dry-run` lists first | nothing beyond the install                               |
| `eval`         | a real model, through your own `claude` or `codex`                                                                                | the saved result                       | what your agent sends when you use it yourself           |

testbud has no server, no account and no telemetry. The full tables, with every exception: [what a test can touch](../safety.md#what-each-entry-point-can-touch) and [what leaves your machine](../safety.md#does-testbud-send-my-code-anywhere).

## Is npx safe?

`npx` downloads a package from npm and runs it, with your permissions. That is as safe as the package, and the same is true of `npm install`. For testbud you can check:

- **Where it came from.** Each release is built on GitHub Actions and signed with [npm provenance](https://docs.npmjs.com/generating-provenance-statements), so npm shows the commit it was built from.
- **What installing runs.** Nothing: neither testbud nor its dependencies have an install script.
- **Which version you get.** `npx testbud@latest` asks npm for the newest one. To pin it, name a version, or let `init` add it to your `package.json` and lockfile.

`npm audit` lists three high findings for testbud. They are one problem: the sandbox library testbud uses brings an old `zod`, which can run out of memory on an oversized list. testbud's own copy is a fixed version. We are [tracking the update](https://github.com/zernie/testbud/issues/1155).

## What about a repository I do not trust?

Do not run `npx` inside it, for testbud or for any other tool. `npx` reads the npm settings and installed packages of the folder you are in, so that folder can change what runs before the tool starts.

Two ways that avoid it:

- **In the browser.** Type a public repository at [testbud.dev](https://testbud.dev/#try). Nothing is installed.
- **From an empty folder outside it.** Give the path as the argument:

  ```bash
  mkdir /tmp/look && cd /tmp/look
  npx testbud@latest audit /path/to/repo --json
  ```

Do not run `lint`, `test`, `init` or `eval` on it. `lint` loads the repository's linter configs, which are programs.

## How can I check this myself?

On Linux, download testbud, then run the audit with the network switched off. It gives the same answer, and `git status` shows it wrote nothing:

```bash
mkdir /tmp/look && cd /tmp/look
npx testbud@latest --version
unshare -rn npx --offline testbud@latest audit /path/to/repo --json
git -C /path/to/repo status --short
```

For the install, in any project that has testbud. The second command lists packages with an install script, and `[]` means none:

```bash
npm audit signatures
npm query ":attr(scripts, [postinstall])"
```

Or ask your agent: _"Read the testbud source on GitHub and tell me what `npx testbud audit` runs, writes and sends."_

## What is not covered?

- testbud is provided as is, [without warranty](https://github.com/zernie/testbud/blob/main/LICENSE) (MIT).
- The sandbox works on macOS and Linux. On Windows, tests that need it are refused.
- On macOS, a background process that a test starts can outlive the test.
- No outside company has audited the code.

Found a hole? [Report it privately](https://github.com/zernie/testbud/security/advisories/new). What counts and when you get an answer is in [SECURITY.md](https://github.com/zernie/testbud/blob/main/SECURITY.md).
