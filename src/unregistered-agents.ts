/**
 * The files under an agents directory that the harness reads as documentation
 * rather than registering as subagents, and the entries without them — so no
 * check downstream counts, charges or grades a file the harness never loads
 * (#1123).
 *
 * Which files those are is the dialect's fact (`core/agent-files.ts`); this
 * module supplies what the fact needs: that the file is in an agents folder, and
 * its SCOPE, both as the loader read them. Neither the key nor the path can tell
 * the scope: the loader keys a project's agents and a plugin's under one prefix,
 * and a plugin manifest may list a file that sits in the project's directory.
 */
import {
  agentFileVerdict,
  describeAgentNotLoaded,
} from "./core/agent-files.js";
import type { HarnessDialect } from "./core/dialect.js";
import type { LoadedEntry } from "./plugin-loader.js";

/** A file in an agents directory the harness does not register, and why. */
export interface UnregisteredAgentFile {
  /** The file-map key, as every other check names the file before remapping. */
  readonly path: string;
  /** One line naming the file and why it is not loaded. */
  readonly message: string;
}

/** Every agents-directory file the harness does not register. */
export const unregisteredAgentFiles = (
  entries: readonly LoadedEntry[],
  dialect: HarnessDialect,
): readonly UnregisteredAgentFile[] =>
  entries
    .filter(
      ({ surface, text, projectOnly }) =>
        surface === "agent" &&
        agentFileVerdict(text, projectOnly ? "project" : "plugin", dialect)
          .kind !== "agent",
    )
    .map(({ key }) => ({ path: key, message: describeAgentNotLoaded(key) }));

/** `entries` without the agents at these keys. */
export const withoutAgents = (
  entries: readonly LoadedEntry[],
  gone: readonly UnregisteredAgentFile[],
): readonly LoadedEntry[] =>
  entries.filter(
    (e) => e.surface !== "agent" || !gone.some(({ path }) => path === e.key),
  );
