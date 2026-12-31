/**
 * What the real `codex` loaded, off `codex debug prompt-input`: the input it
 * would send the model, printed without sending it. That input leaves plugins
 * out (0.180.0), so an installed one is read off a session with a scripted model.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import {
  lists,
  type AgentSession,
  type Loaded,
  type LoadingProbe,
  type SkillOffer,
} from "../../testing/loaded-session.test-support.js";
import { listedSkills } from "./offered-skills.js";
import { codexManifest, MANIFEST } from "./manifest.js";
import { codexRuntime } from "./runtime.js";
import { runSession } from "./scripted-session.test-support.js";

function skillsOf({ cwd, home }: AgentSession): Loaded {
  const codexHome = join(home, ".codex");
  mkdirSync(codexHome, { recursive: true });
  // testbud:free-tier — `debug prompt-input` prints the input and sends nothing.
  const run = spawnSync(
    codexRuntime.agentBinary,
    ["debug", "prompt-input", "hi"],
    {
      cwd,
      encoding: "utf8",
      timeout: 20_000,
      killSignal: "SIGKILL",
      stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: codexHome },
    },
  );
  const facts = listedSkills(`{"input":${run.stdout}}`);
  if (!facts.observable) throw new Error(`${facts.why}: ${run.stderr}`);
  return lists(facts.items);
}

/** Every file under `folder`, by its path there. */
const filesOf = (folder: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name))
      .map((path) => [relative(folder, path), readFileSync(path, "utf8")]),
  );

/** The name the plugin at `files` gives itself, which its marketplace must give too. */
function nameIn(files: Readonly<Record<string, string>>): string {
  const read = codexManifest(files[MANIFEST] ?? "");
  const name = read.kind === "read" ? read.manifest["name"] : undefined;
  if (typeof name !== "string") throw new Error(`no name in ${MANIFEST}`);
  return name;
}

/** The skills of the plugin at `folder`, once it is installed. */
async function skillsOfPlugin(
  { cwd, home }: AgentSession,
  folder: string,
): Promise<Loaded> {
  const files = filesOf(folder);
  const name = nameIn(files);
  const { requests } = await runSession({
    at: home,
    cwd,
    plugins: [{ name, files }],
  });
  const facts = listedSkills(requests.at(0) ?? "");
  if (!facts.observable) throw new Error(facts.why);
  // The rest are the skills Codex brings itself.
  return lists(facts.items.filter((item) => item.startsWith(`${name}:`)));
}

/** What it loads is what it offers: both are read off the model's input. */
export const codexOffers: SkillOffer = (repo) => {
  const loaded = skillsOf(repo);
  return Promise.resolve(loaded.kind === "lists" ? loaded.names : []);
};

export const codexLoads: LoadingProbe = {
  ask: async (session) => ({
    skill:
      session.plugin === undefined
        ? skillsOf(session)
        : await skillsOfPlugin(session, session.plugin),
    agent: {
      kind: "does-not-say",
      why: "Codex has no folder of agents, and its input names none",
    },
    command: {
      kind: "does-not-say",
      why: "Codex expands a custom prompt when a person types it, and its input names none",
    },
  }),
  limits: [],
};
