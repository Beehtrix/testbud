/**
 * Test support: what a proof that a price is true is made of, and the questions
 * every agent can be asked. A question that only one agent can answer is in
 * that agent's own folder. `../planted-problems.binary.test.ts` is the table.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { mapValues } from "remeda";
import { expect } from "vitest";

import type { TestableAdapter } from "../core/harness-test-spec.js";
import { cleanupTmpDir, makeTmpDir } from "../core/test-utils.js";
import { runHarnessTestWith } from "../harness-test.js";
import { worldHost } from "../host/world-host.io.js";
import {
  harnessOn,
  type HarnessTestOptions,
} from "./harnesses.test-support.js";
import { layDown } from "./mcp-repositories.test-support.js";
import { PING_SERVER } from "./mcp-run-names.test-support.js";
import type { Files } from "./setup-files.test-support.js";

/** What became of the planted thing in a session of the real program. */
export type Fate =
  /** It did its job. */
  | "works"
  /** The session went on without it. */
  | "does nothing"
  /** It, or the whole session, ended in an error. */
  | "fails";

/** Runs the program in a repository of these files and says what it did. */
export type Ask = (adapter: TestableAdapter, repo: Files) => Promise<Fate>;

/** One way to change a repository. */
export type Change = (repo: Files, adapter: TestableAdapter) => Files;

/** One shape of the mistake, and the same repository without it. */
export interface Proof {
  /** The title of a shape other than the planted one, and how it is made of it. */
  readonly shape?: { readonly title: string; readonly from: Change };
  /** Takes the mistake out, and nothing else. */
  readonly fix: Change;
  readonly ask: Ask;
  /** What the mistake costs. Default: "does nothing". */
  readonly broken?: Exclude<Fate, "works">;
}

/** Replaces `wrong` in every file; a fix that finds nothing to fix is no fix. */
export const respell =
  (wrong: string, right: string): Change =>
  (repo) => {
    const texts = Object.values(repo);
    if (!texts.some((text) => text.includes(wrong)))
      throw new Error(`no file of the repository says ${wrong}`);
    return mapValues(repo, (text) => text.replaceAll(wrong, right));
  };

/** Adds files, or replaces them. */
export const withFiles =
  (files: Files): Change =>
  (repo) => ({ ...repo, ...files });

/** The project's MCP config, where the agent reads it, with these servers. */
export const withServers =
  (servers: Readonly<Record<string, object>>): Change =>
  (repo, { layout }) => {
    const file = layout.mcpFiles.at(-1);
    if (file === undefined) throw new Error("the agent reads no MCP config");
    return {
      ...repo,
      [file.path]: file.codec.render({ [file.key[0]]: servers }),
    };
  };

const RAN = "ran.txt";
const UP = "up.txt";
const LOG = "calls.txt";

/** A server that leaves a file when it is started. */
export const MARKING_SERVER = {
  marks: { command: "sh", args: ["-c", `echo up > ${UP}`] },
};

/** The script behind {@link PINGED}, which the repository has to hold. */
export const PING_SCRIPT = { "ping.cjs": PING_SERVER };

/** A server that runs, and writes down every call it gets. */
export const PINGED = {
  command: process.execPath,
  args: ["ping.cjs", LOG, "it", "it", "hook"],
};

/** The project's server `notes`, the one the planted hook calls. */
export const withNotesServer: Change = (repo, adapter) =>
  withServers({ notes: PINGED })({ ...repo, ...PING_SCRIPT }, adapter);

type HarnessRun = Awaited<ReturnType<typeof runHarnessTestWith>>;

/** A question about a session that makes one shell call and ends. */
const afterShellCall =
  (works: (run: HarnessRun) => boolean) =>
  (options: HarnessTestOptions = {}): Ask =>
  async (adapter, files) => {
    const tool = adapter.dialect.unboundedTools?.[0] ?? "";
    await using run = await runHarnessTestWith(
      worldHost,
      harnessOn(adapter, options),
      {
        project: { files },
        model: [
          { tool, input: { command: `echo ran > ${RAN}` } },
          { text: "done" },
        ],
        sandbox: { dangerouslyUnsandboxed: "a repository this test wrote" },
        timeoutMs: 60_000,
      },
    );
    if (run.exitCode !== 0 && run.modelRequests.length === 0) return "fails";
    // Guards: a session that never got to the call, read as a dead hook.
    expect(run.file(RAN)).not.toBeNull();
    return works(run) ? "works" : "does nothing";
  };

/** Does the hook fire before the shell call? */
export const hookFires = afterShellCall((run) => {
  if (!run.hooks.observable) throw new Error("the run cannot see its hooks");
  return run.hooks.fired.some(({ event }) => event === "PreToolUse");
});

/** Is {@link MARKING_SERVER} started? */
export const serverStarts = afterShellCall((run) => run.file(UP) !== null);

/** Does the hook reach {@link withNotesServer}'s server? */
export const hookCallsServer = afterShellCall((run) =>
  (run.file(LOG) ?? "").includes("server hook"),
);

const IMPORTED = "THE-IMPORTED-LINE";

/** The import's file, put where the plant says it is. */
export const importedFile = withFiles({
  "notes/not-there.md": `${IMPORTED}\n`,
});

/** A folder in that place, with the text one level down. */
export const importedFolder = withFiles({
  "notes/not-there.md/in-it.md": `${IMPORTED}\n`,
});

/** Does the imported file's text reach the model? */
export const importReachesModel = afterShellCall((run) =>
  run.modelRequests.some(({ system, messages }) =>
    [system, ...messages.map(({ text }) => text)].some((text) =>
      text.includes(IMPORTED),
    ),
  ),
);

/** One session of the agent's program, to its end; what it sent its model. */
export type Session = (start: {
  readonly at: string;
  readonly cwd: string;
}) => Promise<{ readonly requests: readonly unknown[] }>;

const SCRIPT_RAN = "hook-ran.txt";

/** A command that leaves a file in the repository, where a hook runs. */
export const MARK_HOOK = `echo ran > ${SCRIPT_RAN}`;

/**
 * Did the hook's command run? For a session `runHarnessTest` does not take: it
 * refuses a hook whose script is absent before the program is started.
 */
export const commandRuns =
  (session: Session): Ask =>
  async (_, repo) => {
    const at = makeTmpDir("price-proof");
    try {
      const cwd = join(at, "repo");
      layDown(cwd, repo);
      await session({ at, cwd });
      return existsSync(join(cwd, SCRIPT_RAN)) ? "works" : "does nothing";
    } finally {
      cleanupTmpDir(at);
    }
  };
