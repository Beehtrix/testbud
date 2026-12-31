/**
 * What the real `claude` loaded, off the `init` line that opens its
 * stream-json. Nothing listens at the model's address and a failed call is not
 * tried again, so the run ends by itself in under a second, with no model call.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { difference, isDefined, mapValues } from "remeda";

import {
  lists,
  type AgentSession,
  type KnownLimit,
  type LoadingProbe,
} from "../../testing/loaded-session.test-support.js";
import { DROP_IN } from "../../testing/loading-matrix.test-support.js";
import { claudeCodeRuntime } from "./runtime.js";

/** Nothing listens here. */
const NO_MODEL = "http://127.0.0.1:9";

const Names = Schema.Array(Schema.String);
const InitLine = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("init"),
  skills: Names,
  agents: Names,
  slash_commands: Names,
});
const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(InitLine));

/** A config folder that has been asked every first-run question, the folder's trust included. */
function trusting({ cwd, home }: AgentSession): string {
  const dir = join(home, "config");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, ".claude.json"),
    JSON.stringify({
      hasCompletedOnboarding: true,
      projects: { [cwd]: { hasTrustDialogAccepted: true } },
    }),
  );
  return dir;
}

/** One start of the real agent, to its end: what it printed. `others` are more plugins it has. */
export function startSession(
  session: AgentSession,
  others: readonly string[] = [],
): {
  readonly stdout: string;
  readonly stderr: string;
} {
  const plugin = [session.plugin, ...others]
    .filter(isDefined)
    .flatMap((dir) => ["--plugin-dir", dir]);
  // testbud:free-tier — nothing listens at the model's address it is given.
  return spawnSync(
    claudeCodeRuntime.agentBinary,
    ["-p", "hi", "--output-format", "stream-json", "--verbose", ...plugin],
    {
      cwd: session.cwd,
      encoding: "utf8",
      timeout: 20_000,
      killSignal: "SIGKILL",
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        HOME: session.home,
        ...claudeCodeRuntime.wireMock(NO_MODEL).env,
        CLAUDE_CONFIG_DIR: trusting(session),
        CLAUDE_CODE_MAX_RETRIES: "0",
      },
    },
  );
}

function initOf(
  session: AgentSession,
  others: readonly string[],
): typeof InitLine.Type {
  const run = startSession(session, others);
  const init = run.stdout
    .split("\n")
    .flatMap((line) => Option.toArray(decodeLine(line)))
    .at(0);
  if (init === undefined)
    throw new Error(`claude printed no init line: ${run.stdout}${run.stderr}`);
  return init;
}

const KINDS = ["skill", "agent", "command"] as const;

/** The names it lists, as it writes them, with each of `others` installed too. */
export function listedWith(
  session: AgentSession,
  others: readonly string[] = [],
) {
  const { skills, agents, slash_commands } = initOf(session, others);
  return {
    skill: skills,
    agent: agents,
    // A skill is listed as a slash command too.
    command: difference(slash_commands, skills),
  };
}

export const claudeLoads = {
  ask: (session: AgentSession) => mapValues(listedWith(session), lists),
  limits: [
    ...KINDS.map(
      (surface): KnownLimit => ({
        in: "nested",
        surface,
        files: `.claude/skills/${DROP_IN}/**`,
        is: "read, not loaded",
        why: "a plugin in a skills folder loads in a session of that folder's own project, not in one started below it; testbud's reading of the root is of a session at the root",
      }),
    ),
  ],
} satisfies LoadingProbe;
