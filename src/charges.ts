/**
 * What a graded row charges for, and where each of it is written: the lists
 * {@link Deduction.charges} holds. A row's count is the length of its list, so
 * the grade cannot count a thing no file is named for.
 *
 * Points belong to the ROW (`deductionCost`), never to one charge: a row stops
 * at `W_CLASS_MAX`, so eighty charges can cost what two do.
 */
import { relative, resolve } from "node:path";

import { groupBy, hasAtLeast, map, pick, unique, values } from "remeda";

import type { NonEmpty } from "./core/harness-evidence.js";
import { allowedToolTypos } from "./core/skill-allowed-tools.js";
import { missingHooks, registrationsNeeding } from "./scan-core.js";
import type { InConfigFile, ScanReport, SurfacePlace } from "./scan.js";

/** One thing a row charges for. */
export interface Charge {
  /** Each place it is written, in the order read. Relative to the scanned directory. */
  readonly places: NonEmpty<SurfacePlace>;
}

const at = (place: SurfacePlace): Charge => ({
  places: [pick(place, ["path", "id"])],
});

/** One charge for each finding about a skill, an agent or an instruction file. */
export const chargesAt = (
  findings: readonly SurfacePlace[],
): readonly Charge[] => findings.map(at);

/** One charge for each finding about the hooks or MCP config. */
export const chargesInConfig = (
  findings: readonly InConfigFile<object>[],
): readonly Charge[] => findings.map((f): Charge => at({ path: f.configFile }));

/** A file the scan holds by its full path, as the report writes paths. */
const inRepo = (r: Pick<ScanReport, "dir">, file: string): SurfacePlace => ({
  path: relative(resolve(r.dir), file),
});

/** One charge for each hook that cannot block: its config file, and its script when that was read. */
export const hookBlockCharges = (
  r: Pick<ScanReport, "hookBlockFindings" | "dir">,
): readonly Charge[] =>
  r.hookBlockFindings.map(
    ({ configFile, scriptPath }): Charge => ({
      places: [
        { path: configFile },
        ...(scriptPath ? [inRepo(r, scriptPath)] : []),
      ],
    }),
  );

/** A pair of alike skills is one charge, in two places. */
export const overlapCharges = (
  overlaps: ScanReport["descriptionOverlaps"],
): readonly Charge[] =>
  overlaps.map(
    ({ paths: [a, b], ids: [idA, idB] = [undefined, undefined] }) => ({
      places: [placed(a, idA), placed(b, idB)],
    }),
  );

const placed = (path: string, id: string | undefined): SurfacePlace =>
  id === undefined ? { path } : { path, id };

/**
 * One charge for each missing script, in every config file that wires it. The
 * lines come from the inventory: `hooks` keeps one line of each script.
 */
export const missingHookCharges = (
  r: Pick<ScanReport, "hooks" | "hookInventory" | "dir">,
): readonly Charge[] =>
  missingHooks(r.hooks).map(({ script }) => {
    const files = unique(
      registrationsNeeding(script, r.hookInventory, resolve(r.dir)).map(
        (line) => line.file,
      ),
    );
    return hasAtLeast(files, 1)
      ? { places: map(files, (path) => ({ path })) }
      : at(inRepo(r, script)); // a report built by hand, with no inventory
  });

/**
 * One charge for each wrong tool NAME, at every agent that lists it: a name
 * copied into 80 agents is one mistake, fixed once (#1100).
 */
export const deadToolCharges = (
  agents: ScanReport["agents"],
): readonly Charge[] => {
  const listed = agents.flatMap((agent) =>
    agent.toolIssues.map(({ tool }) => ({ tool, agent })),
  );
  return values(groupBy(listed, ({ tool }) => tool)).map((uses) => ({
    places: map(uses, ({ agent }) => pick(agent, ["path", "id"])),
  }));
};

/** One charge for each `disallowedTools` entry that blocks nothing. */
export const disallowedToolCharges = (
  agents: ScanReport["agents"],
): readonly Charge[] =>
  agents.flatMap((a) => a.disallowedToolIssues.map(() => at(a)));

/** One charge for each `allowed-tools` entry that approves nothing. */
export const allowedToolCharges = (
  skills: ScanReport["skills"],
): readonly Charge[] =>
  skills.flatMap((s) => allowedToolTypos(s.allowedTools).map(() => at(s)));
