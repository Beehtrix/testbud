/**
 * Which MCP servers a repository declares for one harness, in which files, and
 * which of those files could not be read. The scan, the live check and the
 * `testbud:mcp` marks all read them here, so they never disagree about a file.
 */
import { mapValues, reverse, unique, uniqueBy } from "remeda";

import { agentPluginsMcpSources } from "./core/agent-plugins.js";
import type { FileView } from "./core/file-view.js";
import type { McpFile } from "./core/layout-files.js";
import { settingsFiles } from "./core/layout-lists.js";
import type { PluginLayout } from "./core/layout.js";
import type { LoadAnswer, McpConfig, NotLoadedFile } from "./core/load.js";
import {
  mcpServersFileOf,
  serversIn,
  serversWritten,
  writtenIn,
  type McpServer,
  type McpServers,
  type McpServersFile,
} from "./core/mcp-servers-file.js";
import type { PluginManifest } from "./core/plugin-manifest.js";
import { jsonSettingsCodec } from "./core/settings-codec.js";
import { manifestIn } from "./hook-blocks.js";
import { answerOf, NOTHING } from "./load-answer.js";
import { join } from "./posix-path.js";
import { rawRepoOf } from "./surface-repo.js";

/** A file whose servers were not read, so any server may be declared in it. */
export type UnreadMcpFile =
  /** Its harness cannot read it either: a defect of the file. */
  | {
      readonly kind: "unparsable";
      readonly file: string;
      readonly reason: string;
      /** A manifest: most declare no servers, so a broken one is no sign of any. */
      readonly manifest: boolean;
    }
  /** It names servers in a place that was not followed, or is not there. */
  | { readonly kind: "not-modelled"; readonly file: string }
  /** A manifest the harness refuses: its servers start for no one. */
  | { readonly kind: "refused"; readonly file: string };

/** The declared MCP servers, and the config files whose servers were not read. */
export interface McpServerSources {
  readonly servers: McpServers;
  /** The same servers by the session that starts them; one name may be in both. */
  readonly bySession: ServersBySession;
  /** Every file of the ones looked in that is there, declaring any or not. */
  readonly files: readonly string[];
  /**
   * The files the harness reads servers from, whatever is under the key: a
   * manifest may name a file there instead of the servers themselves.
   */
  readonly declaring: readonly string[];
  /** The file each of `servers` is declared in, by server name. */
  readonly declaredIn: Readonly<Record<string, string>>;
  /** Non-empty: `servers` is missing whatever these files declare (#742). */
  readonly unread: readonly UnreadMcpFile[];
  /** The files of servers the harness leaves, with the reason. */
  readonly notLoaded: readonly NotLoadedFile[];
}

/** The names of the declared servers: the project's, and the plugin's own. */
export interface ServersBySession {
  readonly project: readonly string[];
  readonly plugin: readonly string[];
}

/** Whether a file whose servers were not read is itself a sign of servers. */
export const hidesServers = (file: UnreadMcpFile): boolean =>
  file.kind === "not-modelled" ||
  (file.kind === "unparsable" && !file.manifest);

/** One MCP config source and what it says about servers. */
interface JudgedMcpFile {
  readonly file: string;
  readonly config: McpServersFile;
  /** The adapter's own answer, not a file of the layout's list. */
  readonly answered?: true;
}

/** A file of the layout's list, with what it declares as an adapter is told. */
interface ListedMcpFile extends JudgedMcpFile {
  /** Absent: it is not there, does not parse, or has no servers' key. */
  readonly written?: McpConfig;
}

/** A file's text through the view, or `undefined` when it holds none there. */
function textIn(view: FileView, file: string): string | undefined {
  const got = view.read(join(view.root, file));
  return got.kind === "text" ? got.text : undefined;
}

const orOverride = (server: McpServer): McpServer =>
  server.kind === "unstartable" && server.why === "no-command-or-url"
    ? { kind: "override" }
    : server;

/**
 * A settings file is one layer of several: the harness merges the user's own
 * file, which testbud never reads, under the project's before it looks for a
 * `command`. So an entry with none there (`enabled = false` alone) changes a
 * server the user has, and is not one that cannot start. Codex does it so:
 * its loader merges the layers as TOML, then parses each server.
 */
const asLayer = (config: McpServersFile): McpServersFile =>
  config.kind === "servers"
    ? { ...config, servers: mapValues(config.servers, orOverride) }
    : config;

const holdsItsKey = ({ config }: JudgedMcpFile): boolean =>
  config.kind === "servers" || config.kind === "wrong-shape";

/** The manifest read as its harness does, which may take a text the codec does not. */
const asReadBy =
  (manifest: PluginManifest) =>
  (file: McpFile): McpFile =>
    manifest.kind === "read" && manifest.path === file.path
      ? { ...file, codec: { ...file.codec, parse: () => manifest.manifest } }
      : file;

const judgedIn =
  (view: FileView) =>
  (file: McpFile): ListedMcpFile => {
    const read = view.read(join(view.root, file.path));
    const judged = { file: file.path, config: mcpServersFileOf(read, file) };
    if (!holdsItsKey(judged) || read.kind !== "text") return judged;
    const servers = writtenIn(read.text, file);
    return { ...judged, written: { file: file.path, servers } };
  };

/** The Agent Plugins standard's root `mcp.json`, when the repo ships its manifest. */
const standardFiles = (view: FileView): readonly McpFile[] =>
  agentPluginsMcpSources((file) => textIn(view, file)).map((path) => ({
    path,
    codec: jsonSettingsCodec,
    key: ["mcpServers"],
  }));

/**
 * The default answer: a manifest's servers are the plugin's alone, and any
 * other file is read in both sessions.
 */
function listedAnswer(
  own: readonly ListedMcpFile[],
  manifests: ReadonlySet<string>,
): LoadAnswer {
  const all = own.flatMap(({ written }) => written ?? []);
  const isPlugin = own.some(
    ({ file, config }) => manifests.has(file) && config.kind !== "absent",
  );
  return {
    project: { ...NOTHING, mcp: all.filter((c) => !manifests.has(c.file)) },
    ...(isPlugin ? { plugin: { ...NOTHING, mcp: all } } : {}),
    notLoaded: [],
  };
}

/** What an adapter's own answer says about one file. */
const answeredConfig = ({
  file,
  servers,
  unparsable,
}: McpConfig): McpServersFile =>
  unparsable === undefined
    ? serversWritten(servers, file)
    : { kind: "unparsable", reason: unparsable };

/** Reads what an answer passes on, by the file's own key where it was judged. */
function judgedAs(
  own: readonly ListedMcpFile[],
): (config: McpConfig) => JudgedMcpFile {
  const judged = new Map(own.map(({ written, config }) => [written, config]));
  return (c) => {
    const config = judged.get(c);
    return config === undefined
      ? { file: c.file, config: answeredConfig(c), answered: true }
      : { file: c.file, config };
  };
}

/** The files whose servers each session starts. */
interface Started {
  readonly project: readonly JudgedMcpFile[];
  readonly plugin: readonly JudgedMcpFile[];
  readonly notLoaded: McpServerSources["notLoaded"];
}

function startedFrom(
  { view, layout }: { readonly view: FileView; readonly layout: PluginLayout },
  own: readonly ListedMcpFile[],
): Started {
  const listed = listedAnswer(own, pathsOf(layout.manifests));
  const at = { view, layout, roots: [], repo: rawRepoOf(view) };
  const answer = answerOf(at, ["mcp"], listed);
  const { project, plugin = NOTHING, notLoaded } = answer;
  const judge = judgedAs(own);
  return {
    project: project.mcp.map(judge),
    plugin: plugin.mcp.map(judge),
    notLoaded,
  };
}

/** By whose session: a project's may have the Agent Plugins standard's too. */
const sessionsOf = (
  { project, plugin }: Started,
  standard: readonly JudgedMcpFile[],
): McpServerSources["bySession"] => ({
  project: namesIn([...project, ...standard]),
  plugin: namesIn(plugin),
});

/** Why the servers of a file that is there were not read, if they were not. */
const unreadIn =
  (manifests: ReadonlySet<string>) =>
  ({ file, config, answered }: JudgedMcpFile): readonly UnreadMcpFile[] => {
    const manifest = manifests.has(file);
    if (config.kind === "wrong-shape" && (manifest || answered === true))
      return [{ kind: "not-modelled", file }];
    return config.kind === "unparsable" || config.kind === "wrong-shape"
      ? [{ kind: "unparsable", file, reason: config.reason, manifest }]
      : [];
  };

/** Every server of `judged` with its file; of one name the last is kept. */
const merged = (
  judged: readonly JudgedMcpFile[],
): Pick<McpServerSources, "servers" | "declaredIn"> => {
  const declared = judged.flatMap(({ file, config }) =>
    Object.entries(serversIn(config)).map(([name, server]) => ({
      file,
      name,
      server,
    })),
  );
  return {
    servers: Object.fromEntries(declared.map((d) => [d.name, d.server])),
    declaredIn: Object.fromEntries(declared.map((d) => [d.name, d.file])),
  };
};

const namesIn = (judged: readonly JudgedMcpFile[]): readonly string[] =>
  Object.keys(merged(judged).servers);

/** The files that are there. */
const filesIn = (judged: readonly JudgedMcpFile[]): readonly string[] =>
  unique(judged.filter((j) => j.config.kind !== "absent").map((j) => j.file));

const pathsOf = (
  files: readonly { readonly path: string }[],
): ReadonlySet<string> => new Set(files.map((f) => f.path));

/** The sources not read, each once, the refused manifest last. */
const notReadIn = (
  layout: PluginLayout,
  files: readonly JudgedMcpFile[],
  manifest: PluginManifest,
): readonly UnreadMcpFile[] =>
  uniqueBy(
    [
      ...files.flatMap(unreadIn(pathsOf(layout.manifests))),
      ...refusedBy(manifest),
    ],
    (u) => u.file,
  );

const refusedBy = (manifest: PluginManifest): readonly UnreadMcpFile[] =>
  manifest.kind === "refused" ? [{ kind: "refused", file: manifest.path }] : [];

/** The harness's own files. The manifest is read as the harness reads it. */
const ownFiles = (
  view: FileView,
  layout: PluginLayout,
  manifest: PluginManifest,
): readonly ListedMcpFile[] =>
  layout.mcpFiles.map(asReadBy(manifest)).map(judgedIn(view));

/**
 * The MCP servers the repository declares for `layout`'s harness, in either
 * session: those of the files its adapter says are read, then of the Agent
 * Plugins standard's root `mcp.json`, which other clients read. A server
 * declared twice appears once: the plugin's, then the project's, then the
 * standard's.
 */
export function declaredMcpServers(
  view: FileView,
  layout: PluginLayout,
): McpServerSources {
  const manifest = manifestIn(view, layout);
  const own = ownFiles(view, layout, manifest);
  const standard = standardFiles(view).map(judgedIn(view));
  const sessions = startedFrom({ view, layout }, own);
  const started = [...sessions.plugin, ...sessions.project];
  const layers = pathsOf(settingsFiles(layout));
  const judged = [...started, ...standard].map((j) =>
    layers.has(j.file) ? { ...j, config: asLayer(j.config) } : j,
  );
  const broken = own.filter((j) => j.config.kind === "unparsable");
  return {
    // Weakest first: the last entry of a name is the one kept.
    ...merged(reverse(judged)),
    bySession: sessionsOf(sessions, standard),
    files: filesIn([...own, ...judged]),
    declaring: unique(started.map((j) => j.file)),
    unread: notReadIn(layout, [...broken, ...judged], manifest),
    notLoaded: sessions.notLoaded,
  };
}
