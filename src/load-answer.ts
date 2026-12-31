/**
 * Asking an adapter what loads (`PluginLayout.experimental_load`): the one
 * place that does, for every kind. So it is also the one place that takes a
 * refused plugin's session away, whatever the adapter put in it.
 */
import { isDefined, pickBy } from "remeda";

import type { FileView } from "./core/file-view.js";
import type { PluginLayout } from "./core/layout.js";
import type {
  LoadAnswer,
  LoadKind,
  NotLoadedFile,
  SessionLoad,
} from "./core/load.js";
import { pluginManifest, refusalOf } from "./core/plugin-manifest.js";
import type { SurfaceRepo } from "./core/surface-source.js";
import { pluginAt } from "./plugin-at.js";
import { pluginBy } from "./plugin-by.js";

/** The repository one harness is asked about. */
export interface AskedAt {
  readonly view: FileView;
  readonly layout: PluginLayout;
  readonly roots: readonly string[];
  readonly repo: SurfaceRepo;
}

/** A session with nothing in it. */
export const NOTHING: SessionLoad = {
  hooks: [],
  skills: [],
  agents: [],
  commands: [],
  mcp: [],
};

/** What the adapter says loads, or the default answer where it says nothing. */
function saidOf(
  { view, layout, roots, repo }: AskedAt,
  kinds: readonly LoadKind[],
  listed: LoadAnswer,
): LoadAnswer {
  const load = layout.experimental_load;
  if (load === undefined) return listed;
  const plugin = (folder: string) => pluginAt({ repo, layout }, folder);
  const by = pickBy({ pluginBy: pluginBy(view, layout) }, isDefined);
  return load({ repo, layout, roots, kinds, listed, plugin, ...by });
}

/** Every entry of a session, each with its kind. */
const entriesOf = ({
  hooks,
  skills,
  agents,
  commands,
  mcp,
}: SessionLoad): readonly Omit<NotLoadedFile, "why">[] => [
  ...skills.map((entry) => ({ surface: "skill" as const, entry })),
  ...agents.map((entry) => ({ surface: "agent" as const, entry })),
  ...commands.map((entry) => ({ surface: "command" as const, entry })),
  ...hooks.map((h) => ({ surface: "hook" as const, entry: { path: h.file } })),
  ...mcp.map((m) => ({ surface: "mcp" as const, entry: { path: m.file } })),
];

const keyOf = ({ surface, entry }: Omit<NotLoadedFile, "why">): string =>
  JSON.stringify([surface, entry.path, entry.id]);

/** `answer` with nothing in the plugin's session, and the reason on each file only it had. */
function withoutPlugin(
  { project, plugin = NOTHING, notLoaded }: LoadAnswer,
  why: string,
): LoadAnswer {
  const kept = new Set(entriesOf(project).map(keyOf));
  const left = entriesOf(plugin).filter((e) => !kept.has(keyOf(e)));
  return {
    project,
    notLoaded: [...notLoaded, ...left.map((e) => ({ ...e, why }))],
  };
}

/** What each session loads: the adapter's answer, less a plugin its harness refuses. */
export function answerOf(
  at: AskedAt,
  kinds: readonly LoadKind[],
  listed: LoadAnswer,
): LoadAnswer {
  const manifest = pluginManifest(at.layout, (path) => at.repo.read(path));
  const answer = saidOf(at, kinds, listed);
  return manifest.kind === "refused"
    ? withoutPlugin(answer, refusalOf(manifest))
    : answer;
}
