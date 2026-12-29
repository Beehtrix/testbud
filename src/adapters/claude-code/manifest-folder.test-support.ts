/**
 * A repository with one of each kind of file in its manifest folder, and which
 * of them a session of the real `claude` has.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { layDown } from "../../testing/mcp-repositories.test-support.js";
import { runSession } from "./scripted-session.test-support.js";

export type Files = Readonly<Record<string, string>>;

export const DIR = ".claude-plugin";
export const SKILL = `${DIR}/skills/dig/SKILL.md`;
export const AGENT = `${DIR}/agents/digger.md`;
export const COMMAND = `${DIR}/commands/look.md`;
export const HOOKS = `${DIR}/hooks/hooks.json`;
export const SCRIPT = `${DIR}/hooks/run.sh`;

const text = (name: string): string =>
  `---\nname: ${name}\ndescription: Use ${name}\n---\nBody\n`;
/** A command that writes `mark` into the log beside the repository. */
export const writes = (log: string, mark: string): string =>
  `echo ${mark} >> '${log}'`;
export const registers = (command: string): string =>
  JSON.stringify({
    hooks: { SessionStart: [{ hooks: [{ type: "command", command }] }] },
  });

/** One of each kind, all in the manifest folder. */
export const inside = (log: string): Files => ({
  [SKILL]: text("dig"),
  [AGENT]: text("digger"),
  [COMMAND]: "---\ndescription: Look\n---\nBody\n",
  [HOOKS]: registers(writes(log, HOOKS)),
});
export const manifest = (more: object = {}): Files => ({
  [`${DIR}/plugin.json`]: JSON.stringify({
    name: "mine",
    version: "1.0.0",
    description: "d",
    ...more,
  }),
});
export const listing = (entry: object): Files => ({
  [`${DIR}/marketplace.json`]: JSON.stringify({
    name: "m",
    owner: { name: "o" },
    plugins: [{ name: "mine", description: "d", ...entry }],
  }),
});

/** One repository and how a session gets it. */
export interface Laid {
  readonly files: (log: string) => Files;
  /** Installed out of its own marketplace; otherwise loaded from the root. */
  readonly installed?: true;
}

/** Lays the repository down at `at`; the folder it is in. */
export function repoAt(at: string, { files }: Laid): string {
  const repo = join(at, "repo");
  layDown(repo, files(join(at, "log")));
  return repo;
}

/** The files of the manifest folder one session has, by the names it gives them. */
export async function loadedIn(
  at: string,
  laid: Laid,
): Promise<readonly string[]> {
  layDown(at, { log: "" });
  const repo = repoAt(at, laid);
  const session = await runSession({
    at,
    cwd: join(at, "empty"),
    ...(laid.installed === true
      ? { installed: { market: repo, id: "mine@m" } }
      : { plugins: [repo] }),
  });
  const mine = (names: readonly string[], ...ends: readonly string[]) =>
    names.some((n) => ends.some((end) => n.endsWith(`:${end}`)));
  const { agents, commands, skills } = session;
  const ran = readFileSync(join(at, "log"), "utf8").split("\n");
  // A listed file loads as what the key says, whatever folder it is in: a skill
  // listed as an agent is one, by its name, and as a command by its file's.
  const has: Readonly<Record<string, boolean>> = {
    [AGENT]: mine([...agents, ...commands], "digger"),
    [COMMAND]: mine([...agents, ...commands], "look"),
    [HOOKS]: ran.includes(HOOKS),
    [SCRIPT]: ran.includes(SCRIPT),
    [SKILL]: mine([...agents, ...skills], "dig") || mine(commands, "SKILL"),
  };
  return Object.keys(has).filter((file) => has[file]);
}
