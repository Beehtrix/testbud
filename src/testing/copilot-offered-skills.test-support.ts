/**
 * The skills and subagents the real `copilot` has, with no account: offline, it
 * takes any model server, here one that keeps the first request and ends the
 * run. The skills are one `<name>` each inside `<available_skills>` of its
 * system text, the subagents the values its `task` tool takes.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { json, text } from "node:stream/consumers";
import { promisify } from "node:util";

import * as Schema from "effect/Schema";

import type {
  AgentSession,
  SkillOffer,
} from "./loaded-session.test-support.js";

const TIMEOUT_MS = 45_000;
const HOST = "127.0.0.1";

const Request = Schema.Struct({
  system: Schema.Unknown,
  tools: Schema.Array(
    Schema.Struct({ name: Schema.String, input_schema: Schema.Unknown }),
  ),
});
/** The `task` tool's input: what may be named as the subagent. */
const TaskInput = Schema.Struct({
  properties: Schema.Struct({
    agent_type: Schema.Struct({ enum: Schema.Array(Schema.String) }),
  }),
});
const isTaskInput = Schema.is(TaskInput);

const programsEnv = (home: string) => ({
  PATH: process.env["PATH"],
  HOME: home,
  COPILOT_OFFLINE: "true",
});

const started = (url: string, { cwd, home }: AgentSession) =>
  spawn("copilot", ["-p", "hi"], {
    cwd,
    env: {
      ...programsEnv(home),
      COPILOT_PROVIDER_TYPE: "anthropic",
      COPILOT_PROVIDER_BASE_URL: url,
      COPILOT_PROVIDER_API_KEY: "none",
      COPILOT_MODEL: "claude-sonnet-4.5",
    },
    stdio: ["ignore", "ignore", "pipe"],
    // Its helpers go with it: one left over still writes to the home.
    detached: true,
  });

const stop = ({ pid }: Pick<ChildProcess, "pid">): void => {
  if (pid !== undefined) process.kill(-pid, "SIGKILL");
};

/** The first request for an answer that a session sends. */
async function firstRequest(session: AgentSession): Promise<unknown> {
  const server = createServer();
  const asked = new Promise<unknown>((resolve) => {
    server.on("request", (req, res) => {
      if (req.method !== "POST") {
        res.end("{}");
        return;
      }
      void json(req).then(resolve);
    });
  });
  server.listen(0, HOST);
  await once(server, "listening");
  const at = server.address();
  const port = typeof at === "object" && at !== null ? at.port : 0;
  const agent = started(`http://${HOST}:${String(port)}`, session);
  const ended = text(agent.stderr).then((said) => {
    throw new Error(`copilot ended with no request: ${said}`);
  });
  const late = setTimeout(() => {
    stop(agent);
  }, TIMEOUT_MS);
  try {
    return await Promise.race([asked, ended]);
  } finally {
    clearTimeout(late);
    // It ends no sooner than it is killed, and then `ended` has nobody waiting.
    ended.catch(() => undefined);
    if (agent.exitCode === null) stop(agent);
    server.closeAllConnections();
    server.close();
  }
}

/** Installs the plugin in `folder` for the user at `home`; what it says when it refuses. */
export async function copilotRefuses(
  folder: string,
  home: string,
): Promise<string | null> {
  mkdirSync(home, { recursive: true });
  try {
    await promisify(execFile)("copilot", ["plugin", "install", folder], {
      cwd: home,
      env: programsEnv(home),
      timeout: TIMEOUT_MS,
    });
    return null;
  } catch (error) {
    return String(error);
  }
}

/** The names of the skills it offers and of the subagents it has, its own included. */
export async function copilotHas(session: AgentSession) {
  mkdirSync(session.home, { recursive: true });
  if (session.plugin !== undefined) {
    const why = await copilotRefuses(session.plugin, session.home);
    if (why !== null) throw new Error(why);
  }
  const { system, tools } = Schema.decodeUnknownSync(Request)(
    await firstRequest(session),
  );
  // One text or a list of them: its JSON holds the names either way.
  const list = /<available_skills>(.*?)<\/available_skills>/s.exec(
    JSON.stringify(system),
  )?.[1];
  if (list === undefined) throw new Error("copilot sent no list of skills");
  const task = tools.find(({ name }) => name === "task")?.input_schema;
  return {
    skills: [...list.matchAll(/<name>(.*?)<\/name>/g)].flatMap(
      ([, name]) => name ?? [],
    ),
    agents: isTaskInput(task) ? task.properties.agent_type.enum : [],
  };
}

export const copilotOffers: SkillOffer = async (session) =>
  (await copilotHas(session)).skills;
