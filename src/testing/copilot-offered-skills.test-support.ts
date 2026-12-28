/**
 * The skills the real `copilot` offers the model, with no account: offline, it
 * takes any model server, here the scripted one. They are read off the first
 * request it sends, one `<name>` each inside `<available_skills>`.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { text } from "node:stream/consumers";

import { startMock } from "../mock-model.js";
import type {
  AgentSession,
  SkillOffer,
} from "./loaded-session.test-support.js";

const TIMEOUT_MS = 45_000;

/** Runs it to its end, reaching only `url`; what it printed on stderr. */
function ran(url: string, { cwd, home }: AgentSession): Promise<string> {
  const agent = spawn("copilot", ["-p", "hi"], {
    cwd,
    env: {
      PATH: process.env["PATH"],
      HOME: home,
      COPILOT_OFFLINE: "true",
      COPILOT_PROVIDER_TYPE: "anthropic",
      COPILOT_PROVIDER_BASE_URL: url,
      COPILOT_PROVIDER_API_KEY: "none",
      COPILOT_MODEL: "claude-sonnet-4.5",
    },
    stdio: ["ignore", "ignore", "pipe"],
    timeout: TIMEOUT_MS,
    killSignal: "SIGKILL",
  });
  return text(agent.stderr);
}

export const copilotOffers: SkillOffer = async (session) => {
  mkdirSync(session.home, { recursive: true });
  const model = await startMock([{ text: "done" }]);
  try {
    const said = await ran(model.url, session);
    const list = /<available_skills>(.*?)<\/available_skills>/s.exec(
      model.requests[0]?.system ?? "",
    )?.[1];
    if (list === undefined) throw new Error(`copilot sent no skills: ${said}`);
    return [...list.matchAll(/<name>(.*?)<\/name>/g)].flatMap(
      ([, name]) => name ?? [],
    );
  } finally {
    model.close();
  }
};
