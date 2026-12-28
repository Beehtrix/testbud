/**
 * Where Codex finds MCP servers (0.153.0 and 0.180.0, held by
 * `./mcp-loading.binary.test.ts`). In the repository: `config.toml` alone. In
 * an installed plugin: the one place its manifest's `mcpServers` names, the
 * servers themselves or a `./` path of a file with them, and otherwise the
 * plugin's `.mcp.json`. A list there is ignored.
 *
 * 🔴 NO `remeda` AND NO SCHEMA LIBRARY HERE: a compiled hook loads the layout
 * this is part of.
 */
import { posix } from "node:path";

import type {
  Load,
  LoadInput,
  McpConfig,
  SessionLoad,
} from "../../entries/harness/kit.js";

const MANIFEST = ".codex-plugin/plugin.json";
const STANDARD = ".mcp.json";
const KEY = "mcpServers";

const NONE: SessionLoad = {
  hooks: [],
  skills: [],
  agents: [],
  commands: [],
  mcp: [],
};

type Json = Readonly<Record<string, unknown>>;

const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The JSON object in the file at `path`; `undefined` when there is none. */
function recordAt({ repo }: LoadInput, path: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(repo.read(path) ?? "");
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The servers of a file: under the key, or bare at the top. */
function serversAt(input: LoadInput, file: string): McpConfig {
  const held = recordAt(input, file);
  return { file, servers: held?.[KEY] ?? held };
}

/** What an installed plugin starts. */
function pluginMcp(input: LoadInput): readonly McpConfig[] {
  const named = recordAt(input, MANIFEST)?.[KEY];
  if (isRecord(named)) return [{ file: MANIFEST, servers: named }];
  if (typeof named === "string" && named.startsWith("./"))
    return [serversAt(input, posix.normalize(named))];
  return input.repo.read(STANDARD) === null ? [] : [serversAt(input, STANDARD)];
}

/** What Codex loads in a repository, for `experimental_load`. */
export const codexLoad: Load = (input) => {
  const { kinds, listed, repo } = input;
  if (!kinds.includes("mcp")) return listed;
  if (repo.read(MANIFEST) !== null)
    return {
      ...listed,
      plugin: { ...(listed.plugin ?? NONE), mcp: pluginMcp(input) },
    };
  if (repo.read(STANDARD) === null) return listed;
  const left = {
    surface: "mcp" as const,
    entry: { path: STANDARD },
    why: `Codex reads ${STANDARD} only in a plugin, and this repository is none: declare the servers in .codex/config.toml, or add ${MANIFEST}`,
  };
  return { ...listed, notLoaded: [...listed.notLoaded, left] };
};
