/**
 * One `codex exec` on a scripted model that calls MCP tools. Codex declares
 * the tools of a server as a namespace (`mcp__good`) and takes a call to one
 * only with that namespace beside the tool's own name (0.153.0, 0.180.0),
 * which `startCodexMock` does not write. A plugin is installed from a
 * marketplace, as a person does it.
 */
import { mkdirSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { join, posix } from "node:path";

import { tomlSettingsCodec } from "../../core/settings-codec.js";
import { experimental_renderResponsesStream } from "../../entries/harness/kit.js";
import { layDown } from "../../testing/mcp-repositories.test-support.js";
import { runToEnd } from "../../testing/run-to-end.test-support.js";
import { codexMockArgs, codexMockEnv, codexRuntime } from "./runtime.js";

type Files = Readonly<Record<string, string>>;

/** A plugin to install. */
export interface Plugin {
  /** What the marketplace calls it: the name in its manifest, or Codex refuses it. */
  readonly name: string;
  readonly files: Files;
  /** The folder of `files` the marketplace names as the plugin. Default: all of them. */
  readonly within?: string;
}

/** The start of one session. */
export interface ScriptedSession {
  /** A folder of its own: the home and the marketplace are made in it. */
  readonly at: string;
  /** The repository it runs in, trusted. */
  readonly cwd: string;
  readonly plugins?: readonly Plugin[];
  /** The user's own `config.toml`, beside the trust. */
  readonly userConfig?: Readonly<Record<string, unknown>>;
  /** The namespaces whose tool `ping` the model calls, one after another. */
  readonly calls?: readonly string[];
}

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
async function codex(
  args: readonly string[],
  cwd: string,
  env: Env,
): Promise<string> {
  const binary = codexRuntime.agentBinary;
  const { stdout, stderr } = await runToEnd({ binary, args, cwd, env });
  return `${stdout}${stderr}`;
}

/** Makes a marketplace of `plugins` and lets `env`'s home have it. */
async function offer(
  at: string,
  plugins: readonly Plugin[],
  env: Env,
): Promise<void> {
  const market = join(at, "market");
  // A manifest with no name takes its folder's (0.180.0), so the two agree.
  const folder = ({ name }: Plugin, i: number): string =>
    posix.join("plugins", /^\w+$/.test(name) ? name : `p-${String(i)}`);
  layDown(market, {
    ".agents/plugins/marketplace.json": JSON.stringify({
      name: "m",
      plugins: plugins.map((plugin, i) => ({
        name: plugin.name,
        source: {
          source: "local",
          path: `./${posix.join(folder(plugin, i), plugin.within ?? "")}`,
        },
        policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
        category: "Productivity",
      })),
    }),
  });
  plugins.forEach((plugin, i) => {
    layDown(join(market, folder(plugin, i)), plugin.files);
  });
  await codex(["plugin", "marketplace", "add", market], at, env);
}

const add = (at: string, { name }: Plugin, env: Env): Promise<string> =>
  codex(["plugin", "add", "--marketplace", "m", "--", name], at, env);

/** What the session sent its model, request by request, and all it printed. */
export interface Ended {
  readonly requests: readonly string[];
  readonly printed: string;
}

/**
 * With plugins on, Codex downloads its catalog into the home and does not wait
 * for that to end, so a test that then removed the home failed with ENOTEMPTY.
 * It opens this file first and gives up when it cannot: a directory here means
 * the download never starts (`startup_sync.rs`, 0.153.0 and 0.180.0).
 */
const CATALOG_LOCK = ".codex/.tmp/plugins.sync.lock";

/** The mock's arguments. Plugins, which `codexMockArgs` turns off, are on only for a session that has one. */
const mockArgs = (
  { plugins }: ScriptedSession,
  url: string,
): readonly string[] => [
  ...codexMockArgs(url),
  ...(plugins === undefined ? [] : ["-c", "features.plugins=true"]),
];

/** A home in `at` with this `config.toml`, and the environment that has it. */
function homeIn(at: string, config: Readonly<Record<string, unknown>>): Env {
  const home = join(at, "home");
  layDown(home, { ".codex/config.toml": tomlSettingsCodec.render(config) });
  mkdirSync(join(home, CATALOG_LOCK), { recursive: true });
  return {
    PATH: process.env.PATH,
    HOME: home,
    CODEX_HOME: join(home, ".codex"),
    ...codexMockEnv(),
  };
}

/** Which of `plugins` Codex lets a person install, each in its place. `at` is a folder of its own. */
export async function installable(
  at: string,
  plugins: readonly Plugin[],
): Promise<readonly boolean[]> {
  const env = homeIn(at, {});
  await offer(at, plugins, env);
  const taken: boolean[] = [];
  for (const plugin of plugins)
    taken.push(
      await add(at, plugin, env).then(
        () => true,
        () => false,
      ),
    );
  return taken;
}

/** Runs the session to its end. Throws when it does not end well. */
export async function runSession(session: ScriptedSession): Promise<Ended> {
  const { at, cwd, userConfig = {}, calls = [], plugins = [] } = session;
  const env = homeIn(at, {
    ...userConfig,
    projects: { [cwd]: { trust_level: "trusted" } },
  });
  mkdirSync(cwd, { recursive: true });
  if (plugins.length > 0) await offer(at, plugins, env);
  // One after another: each writes the home's one `config.toml`.
  for (const plugin of plugins) await add(at, plugin, env);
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
