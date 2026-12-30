/**
 * One `codex exec` on a scripted model that calls MCP tools. Codex declares
 * the tools of a server as a namespace (`mcp__good`) and takes a call to one
 * only with that namespace beside the tool's own name (0.153.0, 0.180.0),
 * which `startCodexMock` does not write. A plugin is installed from a
 * marketplace, as a person does it.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";

import { tomlSettingsCodec } from "../../core/settings-codec.js";
import { experimental_renderResponsesStream } from "../../entries/harness/kit.js";
import { layDown } from "../../testing/mcp-repositories.test-support.js";
import { codexMockArgs, codexMockEnv, codexRuntime } from "./runtime.js";

type Files = Readonly<Record<string, string>>;

/** The start of one session. */
export interface ScriptedSession {
  /** A folder of its own: the home and the marketplace are made in it. */
  readonly at: string;
  /** The repository it runs in, trusted. */
  readonly cwd: string;
  /** The files of a plugin to install, `.codex-plugin/plugin.json` among them. */
  readonly plugin?: { readonly name: string; readonly files: Files };
  /** Where in the marketplace its folder is. Default: the folder of `files`. */
  readonly source?: string;
  /** The user's own `config.toml`, beside the trust. */
  readonly userConfig?: Readonly<Record<string, unknown>>;
  /** The namespaces whose tool `ping` the model calls, one after another. */
  readonly calls?: readonly string[];
}

const PLUGIN_AT = "plugins/p";

const event = (type: string, data: object): string =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;

/** The stream that calls `ping` of one namespace. */
function callStream(namespace: string, callId: string): string {
  const item = {
    type: "function_call",
    id: `fc_${callId}`,
    call_id: callId,
    namespace,
    name: "ping",
    arguments: "{}",
  };
  const response = { id: `resp_${callId}`, output: [item], usage: null };
  return [
    event("response.created", { response: { id: response.id } }),
    event("response.output_item.done", { output_index: 0, item }),
    event("response.completed", { response }),
  ].join("");
}

const portOf = (address: AddressInfo | string | null): string =>
  String(typeof address === "object" ? (address?.port ?? 0) : 0);

/** A model that makes `calls` and then ends its turn; it keeps every request. */
async function startModel(calls: readonly string[]) {
  const bodies: string[] = [];
  const server = http.createServer((request, response) => {
    const parts: string[] = [];
    request.on("data", (part: Buffer) => parts.push(part.toString()));
    request.on("end", () => {
      if (!(request.url ?? "").endsWith("/responses")) {
        response.writeHead(404).end();
        return;
      }
      bodies.push(parts.join(""));
      const call = calls.at(bodies.length - 1);
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(
        call === undefined
          ? experimental_renderResponsesStream(
              { kind: "text", text: "ok" },
              "m",
            )
          : callStream(call, `c${String(bodies.length)}`),
      );
    });
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  return {
    url: `http://127.0.0.1:${portOf(server.address())}`,
    bodies,
    close: () => server.close(),
  };
}

type Env = Readonly<Record<string, string | undefined>>;

/** One run of `codex` to its end; both of its streams. */
function codex(
  args: readonly string[],
  cwd: string,
  env: Env,
): Promise<string> {
  return new Promise((done, fail) => {
    // testbud:free-tier — the only model it is given is a scripted one of ours.
    const child = spawn(codexRuntime.agentBinary, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
      killSignal: "SIGKILL",
    });
    const out: string[] = [];
    child.stdout.on("data", (d: Buffer) => out.push(d.toString()));
    child.stderr.on("data", (d: Buffer) => out.push(d.toString()));
    child.on("error", fail);
    child.on("close", (code) => {
      if (code === 0) done(out.join(""));
      else
        fail(
          new Error(
            `codex ${args.slice(0, 3).join(" ")} exited ${String(code)}: ${out.join("")}`,
          ),
        );
    });
  });
}

/** Installs `plugin` out of a marketplace made for it. */
async function install(
  { at, source, plugin }: ScriptedSession,
  env: Env,
): Promise<void> {
  if (plugin === undefined) return;
  const market = join(at, "market");
  layDown(market, {
    ".agents/plugins/marketplace.json": JSON.stringify({
      name: "m",
      plugins: [
        {
          name: plugin.name,
          source: { source: "local", path: source ?? `./${PLUGIN_AT}` },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Productivity",
        },
      ],
    }),
  });
  layDown(join(market, PLUGIN_AT), plugin.files);
  await codex(["plugin", "marketplace", "add", market], at, env);
  await codex(["plugin", "add", `${plugin.name}@m`], at, env);
}

/** What the session sent its model, request by request, and all it printed. */
export interface Ended {
  readonly requests: readonly string[];
  readonly printed: string;
}

/**
 * The mock's arguments. Plugins, which `codexMockArgs` turns off, are on only
 * for a session that has one: with them Codex starts to clone its catalog into
 * the home and does not wait for that to end, so the home cannot be removed.
 */
const mockArgs = (
  { plugin }: ScriptedSession,
  url: string,
): readonly string[] => [
  ...codexMockArgs(url),
  ...(plugin === undefined ? [] : ["-c", "features.plugins=true"]),
];

/** Runs the session to its end. Throws when it does not end well. */
export async function runSession(session: ScriptedSession): Promise<Ended> {
  const { at, cwd, userConfig = {}, calls = [] } = session;
  const home = join(at, "home");
  layDown(home, {
    ".codex/config.toml": tomlSettingsCodec.render({
      ...userConfig,
      projects: { [cwd]: { trust_level: "trusted" } },
    }),
  });
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    CODEX_HOME: join(home, ".codex"),
    ...codexMockEnv(),
  };
  mkdirSync(cwd, { recursive: true });
  await install(session, env);
  const model = await startModel(calls);
  try {
    const printed = await codex(
      [
        "exec",
        "--skip-git-repo-check",
        "--dangerously-bypass-hook-trust",
        "--ephemeral",
        "--dangerously-bypass-approvals-and-sandbox",
        "-m",
        "gpt-5-codex",
        ...mockArgs(session, model.url),
        "hi",
      ],
      cwd,
      env,
    );
    return { requests: model.bodies, printed };
  } finally {
    model.close();
  }
}
