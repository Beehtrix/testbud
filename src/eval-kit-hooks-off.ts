/**
 * A project whose own settings turn every hook off, in an eval that denies a
 * tool call with a hook.
 *
 * The run's settings turn hooks back on (`withDenyHook` in
 * `./eval-kit-intercept.ts`), so the deny holds whatever the project says.
 * That also starts the hooks the project turned off, so the eval would
 * measure a setup nobody has: it is refused before any run, naming the file.
 */
import { join } from "node:path";

import * as Schema from "effect/Schema";

import type { KitRunMachine } from "./core/eval-kit/machine.js";
import type { PlannedRequest } from "./core/eval-kit/planned-request.js";
import type { ConfigFile } from "./core/layout-files.js";
import type { RunDefaults } from "./core/live-driver.js";
import { withLaid, type LaidWith } from "./eval-kit-laid.js";
import { KIT_CALLER } from "./eval-kit-tree.js";

/** What the check reads off the live port. */
export interface HooksOffPort {
  readonly laidWith: LaidWith;
  readonly defaults: Pick<RunDefaults, "experimental_interceptTools">;
  /** The project's settings files, the one that wins first. */
  readonly settingsFiles: readonly ConfigFile[];
}

const SettingsSchema = Schema.Record(Schema.String, Schema.Unknown);
type Settings = typeof SettingsSchema.Type;
const isSettings = Schema.is(SettingsSchema);

/** The settings `file` holds in the project at `cwd`; none when it is not there or does not parse. */
function settingsIn(
  machine: Pick<KitRunMachine, "readFile">,
  cwd: string,
  file: ConfigFile,
): Settings {
  const read = machine.readFile(join(cwd, file.path));
  if (read.state !== "present") return {};
  try {
    const parsed: unknown = file.codec.parse(read.text);
    return isSettings(parsed) ? parsed : {};
  } catch {
    // A file nothing can read turns nothing off; the deny hook holds either way.
    return {};
  }
}

/** A settings key that turns hooks off, and the file that sets it. */
interface HooksOff {
  readonly key: string;
  readonly path: string;
}

/** The first of `keys` the project at `cwd` turns on; the first file that names a key decides it. */
function hooksOffAt(
  { laidWith, settingsFiles }: HooksOffPort,
  cwd: string,
  keys: readonly string[],
): HooksOff | undefined {
  const { machine } = laidWith.port;
  const files = settingsFiles.map((file) => ({
    path: file.path,
    settings: settingsIn(machine, cwd, file),
  }));
  return keys.flatMap((key) => {
    const decides = files.find(({ settings }) => key in settings);
    return decides !== undefined && decides.settings[key] === true
      ? [{ key, path: decides.path }]
      : [];
  })[0];
}

/** The project each of `requests` that intercepts a tool starts in, each one once. */
function interceptedProjects(
  requests: readonly PlannedRequest[],
): readonly Pick<PlannedRequest, "project" | "experimental_workspace">[] {
  const projects = requests
    .filter((r) => r.interceptTools !== undefined)
    .map(({ project, experimental_workspace }) => ({
      project,
      experimental_workspace,
    }));
  return [...new Map(projects.map((p) => [JSON.stringify(p), p])).values()];
}

/** Throw when a project that `requests` start in, tools intercepted, turns every hook off. */
export function refuseHooksOff(
  requests: readonly PlannedRequest[],
  port: HooksOffPort,
): void {
  const how = port.defaults.experimental_interceptTools;
  if (how?.kind !== "settings-hook") return;
  const off = interceptedProjects(requests)
    .map((setup) =>
      withLaid(setup, port.laidWith, ({ cwd }) =>
        hooksOffAt(port, cwd, how.hooksOff),
      ),
    )
    .find((found) => found !== undefined);
  if (off === undefined) return;
  throw new Error(
    `${KIT_CALLER}: interceptTools: the project's ${off.path} sets ${off.key}: true. A tool call is denied by a hook, so the run has to turn hooks on, and the project's own hooks would start too. Remove ${off.key} from the project this eval uses, or drop interceptTools`,
  );
}
