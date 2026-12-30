/**
 * One session of the real `claude` on a scripted model, with what a harness
 * test does not take: MCP servers of the user's own config, and a plugin
 * installed from a marketplace. Everything it loads, the caller wrote.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";

import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { startMock, type ModelTurn } from "../../mock-model.js";
import { layDown } from "../../testing/mcp-repositories.test-support.js";
import { MCP_NONBLOCKING_ENV } from "./harness-world.js";
import { claudeCodeRuntime } from "./runtime.js";

/** The start of one session. */
export interface ScriptedSession {
  /** A folder of its own: the session's home is made in it. */
  readonly at: string;
  /** The folder it runs in. */
  readonly cwd: string;
  /** Loaded for this session alone, each from its folder (`--plugin-dir`). */
  readonly plugins?: readonly string[];
  /** Installed first, as a person does: a marketplace's folder and a plugin's id. */
  readonly installed?: { readonly market: string; readonly id: string };
  /** The user's own MCP servers, the ones in `~/.claude.json`. */
  readonly userServers?: Readonly<Record<string, object>>;
  readonly model?: readonly ModelTurn[];
}

const Names = Schema.Array(Schema.String);
const InitLine = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("init"),
  skills: Names,
  agents: Names,
  slash_commands: Names,
});
const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(InitLine));

/** What a session said it has, by the names it gives them, and all it printed. */
export interface Started {
  readonly skills: readonly string[];
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  readonly stdout: string;
}

interface Run {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

/** One run of `claude` to its end; what it printed. */
function claude(args: readonly string[], { cwd, env }: Run): Promise<string> {
  return new Promise((done, fail) => {
    // testbud:free-tier — the model's address is a scripted model of ours.
    const child = spawn(claudeCodeRuntime.agentBinary, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const t0 = Date.now();
    let exited = "no exit event";
    child.on("exit", (c, sig) => {
      exited = `exit ${String(c)} ${String(sig)} after ${Date.now() - t0} ms`;
    });
    const dog = setTimeout(() => {
      const sh = (cmd: string) =>
        spawnSync("sh", ["-c", cmd], { encoding: "utf8", timeout: 15_000 }).stdout;
      const pid = String(child.pid);
      console.log(
        [
          "=====HANG=====",
          `args: ${args.join(" ")}`,
          `cwd: ${cwd}`,
          exited,
          `stdout: ${out.join("")}`,
          `stderr: ${errors.join("")}`,
          "--- processes",
          sh("ps -axo pid,ppid,pgid,stat,etime,command | grep -vE 'grep|/System/|/usr/libexec|/usr/sbin' | cut -c1-260 | tail -60"),
          "--- open files",
          sh(`lsof -p ${pid} | tail -50`),
          "--- sample",
          sh(`sample ${pid} 1 -mayDie 2>/dev/null | head -150`),
          "--- files changed",
          sh(`find '${String(env.HOME)}' -type f | head -60`),
          "--- debug log",
          sh(`cat '${String(env.HOME)}'/config/debug/* | tail -60`),
          "=====END=====",
        ].join("\n"),
      );
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
      fail(new Error("hung: see the dump"));
    }, 25_000);
    child.on("close", () => clearTimeout(dog));
    const out: string[] = [];
    const errors: string[] = [];
    child.stdout.on("data", (d: Buffer) => out.push(d.toString()));
    child.stderr.on("data", (d: Buffer) => errors.push(d.toString()));
    child.on("error", fail);
    child.on("close", (code) => {
      if (code === 0) done(out.join(""));
      else
        fail(
          new Error(
            `claude ${args[0] ?? ""} exited ${String(code)}: ${out.join("")}${errors.join("")}`,
          ),
        );
    });
  });
}

/** The variables of a session with a home of its own under `at`. */
function envOf(session: ScriptedSession, url: string): Run["env"] {
  const home = join(session.at, "home");
  const config = join(home, "config");
  layDown(config, {
    ".claude.json": JSON.stringify({
      hasCompletedOnboarding: true,
      projects: {
        [realpathSync(session.cwd)]: { hasTrustDialogAccepted: true },
      },
      mcpServers: session.userServers ?? {},
    }),
  });
  return {
    PATH: process.env.PATH,
    HOME: home,
    TMPDIR: process.env.TMPDIR,
    ...claudeCodeRuntime.wireMock(url).env,
    CLAUDE_CONFIG_DIR: config,
    DEBUG: "1",
    CLAUDE_CODE_MAX_RETRIES: "0",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    [MCP_NONBLOCKING_ENV]: "0",
  };
}

/** Runs the session to its end. Throws when it does not start or does not end well. */
export async function runSession(session: ScriptedSession): Promise<Started> {
  mkdirSync(session.cwd, { recursive: true });
  const mock = await startMock(session.model ?? [{ text: "ok" }]);
  try {
    const run = { cwd: session.cwd, env: envOf(session, mock.url) };
    if (session.installed !== undefined) {
      const { market, id } = session.installed;
      await claude(["plugin", "marketplace", "add", market], run);
      await claude(["plugin", "install", id], run);
    }
    const plugins = (session.plugins ?? []).flatMap((p) => ["--plugin-dir", p]);
    const stdout = await claude(
      ["-p", "hi", "--output-format", "stream-json", "--verbose", ...plugins],
      run,
    );
    const init = stdout
      .split("\n")
      .flatMap((line) => Option.toArray(decodeLine(line)))
      .at(0);
    if (init === undefined)
      throw new Error(`claude printed no init line: ${stdout}`);
    const { skills, agents, slash_commands: commands } = init;
    return { skills, agents, commands, stdout };
  } finally {
    mock.close();
  }
}
